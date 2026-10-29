using Microsoft.Extensions.DependencyInjection;
using SmartTranscribe.Api.Organizer;

namespace SmartTranscribe.Api.Tests;

public sealed class OrganizerEndpointsTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private const string Base = "/api/organizer";

    private readonly HttpClient client = factory.CreateClient();
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private static async Task<JsonElement> Body(HttpResponseMessage resp) => await resp.Content.ReadFromJsonAsync<JsonElement>(Ct);

    private static async Task<string?> Detail(HttpResponseMessage resp) => (await Body(resp)).GetProperty("detail").GetString();

    private static string[] Names(JsonElement catalog, string list) =>
        [.. catalog.GetProperty(list).EnumerateArray().Select(e => e.GetProperty("name").GetString()!)];

    private static string[] Ids(JsonElement catalog, string list) =>
        [.. catalog.GetProperty(list).EnumerateArray().Select(e => e.GetProperty("id").GetString()!)];

    private Task<JsonElement> GetCatalog() => client.GetFromJsonAsync<JsonElement>(Base, Ct);

    private Task<HttpResponseMessage> PostColor(string name, string tone) => client.PostAsJsonAsync($"{Base}/colors", new { name, tone }, Ct);

    private Task<HttpResponseMessage> PostTag(string name) => client.PostAsJsonAsync($"{Base}/tags", new { name }, Ct);

    private async Task<string> CreateColor(string name, string tone)
    {
        var resp = await PostColor(name, tone);
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        return (await Body(resp)).GetProperty("id").GetString()!;
    }

    private async Task<string> CreateTag(string name)
    {
        var resp = await PostTag(name);
        Assert.Equal(HttpStatusCode.Created, resp.StatusCode);
        return (await Body(resp)).GetProperty("id").GetString()!;
    }

    private OrganizerStore Store => factory.Services.GetRequiredService<OrganizerStore>();

    /// <summary>The fixture is shared by every test in this class, so each test empties the catalog and builds what it needs.</summary>
    private Task ClearCatalog() => Store.UpdateCatalogAsync(_ => (new OrganizerCatalog([], []), 0), Ct);

    [Fact]
    public async Task Get_returns_seeded_catalog()
    {
        using var fresh = new ApiFactory();
        var resp = await fresh.CreateClient().GetAsync(Base, Ct);

        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        var catalog = await Body(resp);
        Assert.Equal(["Önemli", "Yapılacak", "Yapıldı"], Names(catalog, "colors"));
        Assert.Equal(["red", "yellow", "green"], catalog.GetProperty("colors").EnumerateArray().Select(c => c.GetProperty("tone").GetString()));
        Assert.All(Ids(catalog, "colors"), id => Assert.False(string.IsNullOrEmpty(id)));
        Assert.Equal(0, catalog.GetProperty("tags").GetArrayLength());
    }

    [Fact]
    public async Task Create_color_validates()
    {
        await ClearCatalog();

        var empty = await PostColor("   ", "red");
        Assert.Equal(HttpStatusCode.BadRequest, empty.StatusCode);
        Assert.Equal("Ad boş olamaz.", await Detail(empty));

        var tooLong = await PostColor(new string('a', 25), "red");
        Assert.Equal(HttpStatusCode.BadRequest, tooLong.StatusCode);
        Assert.Equal("Ad en fazla 24 karakter olabilir.", await Detail(tooLong));

        var unknownTone = await PostColor("Bekliyor", "teal");
        Assert.Equal(HttpStatusCode.BadRequest, unknownTone.StatusCode);
        Assert.Equal("Bilinmeyen ton.", await Detail(unknownTone));

        await CreateColor("Önemli", "red");

        var toneTaken = await PostColor("Acil", "red");
        Assert.Equal(HttpStatusCode.BadRequest, toneTaken.StatusCode);
        Assert.Equal("Bu ton başka bir renkte kullanılıyor.", await Detail(toneTaken));

        var nameTaken = await PostColor("ÖNEMLİ", "blue");
        Assert.Equal(HttpStatusCode.BadRequest, nameTaken.StatusCode);
        Assert.Equal("Bu adda bir renk zaten var.", await Detail(nameTaken));

        var created = await PostColor("  Bekliyor  ", "blue");
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var color = await Body(created);
        Assert.Equal("Bekliyor", color.GetProperty("name").GetString());
        Assert.Equal("blue", color.GetProperty("tone").GetString());
        Assert.False(string.IsNullOrEmpty(color.GetProperty("id").GetString()));

        Assert.Equal(["Önemli", "Bekliyor"], Names(await GetCatalog(), "colors"));
    }

    [Fact]
    public async Task Create_color_stops_at_ten()
    {
        await ClearCatalog();

        foreach (var tone in ColorTones.All) await CreateColor($"Renk {tone}", tone);

        var eleventh = await PostColor("Bir fazla", "red");
        Assert.Equal(HttpStatusCode.BadRequest, eleventh.StatusCode);
        Assert.Equal("En fazla 10 renk olabilir.", await Detail(eleventh));
        Assert.Equal(10, (await GetCatalog()).GetProperty("colors").GetArrayLength());
    }

    [Fact]
    public async Task Create_tag_rejects_turkish_case_duplicate()
    {
        await ClearCatalog();

        await CreateTag("İSTANBUL");

        var duplicate = await PostTag("istanbul");
        Assert.Equal(HttpStatusCode.BadRequest, duplicate.StatusCode);
        Assert.Equal("Bu adda bir etiket zaten var.", await Detail(duplicate));

        var trimmed = await PostTag("  Ünal Bey  ");
        Assert.Equal(HttpStatusCode.Created, trimmed.StatusCode);
        Assert.Equal("Ünal Bey", (await Body(trimmed)).GetProperty("name").GetString());

        var tooLong = await PostTag(new string('a', 33));
        Assert.Equal(HttpStatusCode.BadRequest, tooLong.StatusCode);
        Assert.Equal("Ad en fazla 32 karakter olabilir.", await Detail(tooLong));

        var empty = await PostTag("");
        Assert.Equal(HttpStatusCode.BadRequest, empty.StatusCode);
        Assert.Equal("Ad boş olamaz.", await Detail(empty));

        Assert.Equal(["İSTANBUL", "Ünal Bey"], Names(await GetCatalog(), "tags"));
    }

    [Fact]
    public async Task Create_tag_stops_at_two_hundred()
    {
        await ClearCatalog();
        // Filling the catalog through the endpoint would take 200 file writes; only the last request is the point.
        await Store.UpdateCatalogAsync(
            c => (c with { Tags = [.. Enumerable.Range(0, 200).Select(i => new OrganizerTag($"t{i}", $"Etiket {i}"))] }, 0), Ct);

        var extra = await PostTag("Bir fazla");
        Assert.Equal(HttpStatusCode.BadRequest, extra.StatusCode);
        Assert.Equal("En fazla 200 etiket olabilir.", await Detail(extra));
        Assert.Equal(200, (await GetCatalog()).GetProperty("tags").GetArrayLength());
    }

    [Fact]
    public async Task Rename_and_reorder()
    {
        await ClearCatalog();
        var a = await CreateColor("Birinci", "red");
        var b = await CreateColor("İkinci", "green");
        var c = await CreateColor("Üçüncü", "blue");

        // Keeping its own tone is not a conflict.
        var renamed = await client.PutAsJsonAsync($"{Base}/colors/{b}", new { name = " Bekleyen ", tone = "green" }, Ct);
        Assert.Equal(HttpStatusCode.OK, renamed.StatusCode);
        var renamedBody = await Body(renamed);
        Assert.Equal(b, renamedBody.GetProperty("id").GetString());
        Assert.Equal("Bekleyen", renamedBody.GetProperty("name").GetString());
        Assert.Equal("green", renamedBody.GetProperty("tone").GetString());

        // Changing only the case of its own name is not a duplicate.
        var recased = await client.PutAsJsonAsync($"{Base}/colors/{b}", new { name = "BEKLEYEN", tone = "orange" }, Ct);
        Assert.Equal(HttpStatusCode.OK, recased.StatusCode);
        Assert.Equal("orange", (await Body(recased)).GetProperty("tone").GetString());

        var toneTaken = await client.PutAsJsonAsync($"{Base}/colors/{c}", new { name = "Üçüncü", tone = "red" }, Ct);
        Assert.Equal(HttpStatusCode.BadRequest, toneTaken.StatusCode);
        Assert.Equal("Bu ton başka bir renkte kullanılıyor.", await Detail(toneTaken));

        var nameTaken = await client.PutAsJsonAsync($"{Base}/colors/{c}", new { name = "birinci", tone = "blue" }, Ct);
        Assert.Equal(HttpStatusCode.BadRequest, nameTaken.StatusCode);
        Assert.Equal("Bu adda bir renk zaten var.", await Detail(nameTaken));

        var unknown = await client.PutAsJsonAsync($"{Base}/colors/nope", new { name = "x", tone = "pink" }, Ct);
        Assert.Equal(HttpStatusCode.NotFound, unknown.StatusCode);
        Assert.Equal("Bulunamadı.", await Detail(unknown));

        // "order" is a literal route and must not be read as a color id.
        var reversed = await client.PutAsJsonAsync($"{Base}/colors/order", new { ids = new[] { c, b, a } }, Ct);
        Assert.Equal(HttpStatusCode.OK, reversed.StatusCode);
        Assert.Equal([c, b, a], Ids(await Body(reversed), "colors"));
        Assert.Equal([c, b, a], Ids(await GetCatalog(), "colors"));

        foreach (var bad in new[] { new[] { a, b }, [a, a, b], [a, b, "nope"], [a, b, c, a], Array.Empty<string>() })
        {
            var rejected = await client.PutAsJsonAsync($"{Base}/colors/order", new { ids = bad }, Ct);
            Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
            Assert.Equal("Sıralama tüm renkleri bir kez içermeli.", await Detail(rejected));
        }
        var missing = await client.PutAsJsonAsync($"{Base}/colors/order", new { }, Ct);
        Assert.Equal(HttpStatusCode.BadRequest, missing.StatusCode);
        Assert.Equal([c, b, a], Ids(await GetCatalog(), "colors"));
    }

    [Fact]
    public async Task Rename_tag()
    {
        await ClearCatalog();
        var first = await CreateTag("Müşteri");
        await CreateTag("Acil");

        var recased = await client.PutAsJsonAsync($"{Base}/tags/{first}", new { name = " MÜŞTERİ " }, Ct);
        Assert.Equal(HttpStatusCode.OK, recased.StatusCode);
        Assert.Equal("MÜŞTERİ", (await Body(recased)).GetProperty("name").GetString());

        var duplicate = await client.PutAsJsonAsync($"{Base}/tags/{first}", new { name = "acil" }, Ct);
        Assert.Equal(HttpStatusCode.BadRequest, duplicate.StatusCode);
        Assert.Equal("Bu adda bir etiket zaten var.", await Detail(duplicate));

        var unknown = await client.PutAsJsonAsync($"{Base}/tags/nope", new { name = "x" }, Ct);
        Assert.Equal(HttpStatusCode.NotFound, unknown.StatusCode);
        Assert.Equal("Bulunamadı.", await Detail(unknown));

        Assert.Equal(["MÜŞTERİ", "Acil"], Names(await GetCatalog(), "tags"));
    }

    [Fact]
    public async Task Delete_removes_from_catalog()
    {
        await ClearCatalog();
        var color = await CreateColor("Silinecek", "pink");
        var keptColor = await CreateColor("Kalacak", "gray");
        var tag = await CreateTag("Silinecek etiket");

        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"{Base}/colors/{color}", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"{Base}/tags/{tag}", Ct)).StatusCode);

        var catalog = await GetCatalog();
        Assert.Equal([keptColor], Ids(catalog, "colors"));
        Assert.Empty(Ids(catalog, "tags"));

        foreach (var url in new[] { $"{Base}/colors/{color}", $"{Base}/tags/{tag}", $"{Base}/colors/nope", $"{Base}/tags/nope" })
        {
            var gone = await client.DeleteAsync(url, Ct);
            Assert.Equal(HttpStatusCode.NotFound, gone.StatusCode);
            Assert.Equal("Bulunamadı.", await Detail(gone));
        }
    }

    [Fact]
    public async Task Malformed_request_body_is_a_400_not_a_500()
    {
        var resp = await client.PostAsync($"{Base}/colors", new StringContent("{ nope", System.Text.Encoding.UTF8, "application/json"), Ct);

        Assert.Equal(HttpStatusCode.BadRequest, resp.StatusCode);
    }

    [Fact]
    public async Task Unreadable_catalog_file_returns_500_and_is_left_alone()
    {
        using var broken = new ApiFactory();
        var path = Path.Combine(broken.Root, "organizer.json");
        await File.WriteAllTextAsync(path, "{ not json", Ct);
        var http = broken.CreateClient();

        var read = await http.GetAsync(Base, Ct);
        Assert.Equal(HttpStatusCode.InternalServerError, read.StatusCode);
        Assert.Equal("Renk ve etiket listesi okunamadı.", await Detail(read));

        var write = await http.PostAsJsonAsync($"{Base}/tags", new { name = "Yeni" }, Ct);
        Assert.Equal(HttpStatusCode.InternalServerError, write.StatusCode);
        Assert.Equal("Renk ve etiket listesi okunamadı.", await Detail(write));

        Assert.Equal("{ not json", await File.ReadAllTextAsync(path, Ct));
    }
}
