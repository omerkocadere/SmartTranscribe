using System.Globalization;
using System.Text.Json;

namespace SmartTranscribe.Api.Organizer;

public sealed record ColorRequest(string? Name, string? Tone);

public sealed record TagRequest(string? Name);

public sealed record ColorOrderRequest(List<string>? Ids);

/// <summary>
/// The catalog of colors and tags. Every rule is checked inside <see cref="OrganizerStore.UpdateCatalogAsync{T}"/>, under its lock,
/// so two requests cannot both pass a check against the same old catalog.
/// </summary>
public static class OrganizerEndpoints
{
    private const int MaxColors = 10;
    private const int MaxTags = 200;
    private const int MaxColorNameLength = 24;
    private const int MaxTagNameLength = 32;

    // Names are unique the Turkish way: İ/i and I/ı pair up, so "İSTANBUL" and "istanbul" are the same name.
    private static readonly CompareInfo Turkish = CultureInfo.GetCultureInfo("tr-TR").CompareInfo;

    public static IEndpointRouteBuilder MapOrganizerEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/organizer");
        group.AddEndpointFilter(TranslateErrorsAsync);

        group.MapGet("/", async (OrganizerStore store, CancellationToken ct) => Results.Ok(await store.GetCatalogAsync(ct)));
        group.MapPost("/colors", CreateColorAsync);
        group.MapPut("/colors/order", ReorderColorsAsync);
        group.MapPut("/colors/{id}", UpdateColorAsync);
        group.MapDelete("/colors/{id}", DeleteColorAsync);
        group.MapPost("/tags", CreateTagAsync);
        group.MapPut("/tags/{id}", UpdateTagAsync);
        group.MapDelete("/tags/{id}", DeleteTagAsync);
        return app;
    }

    private static async Task<IResult> CreateColorAsync(ColorRequest request, OrganizerStore store, CancellationToken ct)
    {
        var color = await store.UpdateCatalogAsync(catalog =>
        {
            var name = CleanName(request.Name, MaxColorNameLength);
            var tone = KnownTone(request.Tone);
            if (catalog.Colors.Count >= MaxColors) throw new OrganizerValidationException($"En fazla {MaxColors} renk olabilir.");
            EnsureColorIsFree(catalog.Colors, name, tone);

            var created = new OrganizerColor(NewId(), name, tone);
            return (catalog with { Colors = [.. catalog.Colors, created] }, created);
        }, ct);
        return Results.Created($"/api/organizer/colors/{color.Id}", color);
    }

    private static async Task<IResult> UpdateColorAsync(string id, ColorRequest request, OrganizerStore store, CancellationToken ct)
    {
        var color = await store.UpdateCatalogAsync(catalog =>
        {
            var existing = catalog.Colors.FirstOrDefault(c => c.Id == id) ?? throw new OrganizerNotFoundException();
            var name = CleanName(request.Name, MaxColorNameLength);
            var tone = KnownTone(request.Tone);
            EnsureColorIsFree(catalog.Colors.Where(c => c.Id != id), name, tone);

            var updated = existing with { Name = name, Tone = tone };
            return (catalog with { Colors = [.. catalog.Colors.Select(c => c.Id == id ? updated : c)] }, updated);
        }, ct);
        return Results.Ok(color);
    }

    private static async Task<IResult> ReorderColorsAsync(ColorOrderRequest request, OrganizerStore store, CancellationToken ct)
    {
        var reordered = await store.UpdateCatalogAsync(catalog =>
        {
            var byId = catalog.Colors.ToDictionary(c => c.Id);
            if (request.Ids is not { } ids || ids.Count != byId.Count || !ids.ToHashSet().SetEquals(byId.Keys))
                throw new OrganizerValidationException("Sıralama tüm renkleri bir kez içermeli.");

            var next = catalog with { Colors = [.. ids.Select(id => byId[id])] };
            return (next, next);
        }, ct);
        return Results.Ok(reordered);
    }

    private static async Task<IResult> DeleteColorAsync(string id, OrganizerStore store, CancellationToken ct)
    {
        await store.UpdateCatalogAsync(catalog =>
        {
            if (catalog.Colors.All(c => c.Id != id)) throw new OrganizerNotFoundException();
            return (catalog with { Colors = [.. catalog.Colors.Where(c => c.Id != id)] }, 0);
        }, ct);
        return Results.NoContent();
    }

    private static async Task<IResult> CreateTagAsync(TagRequest request, OrganizerStore store, CancellationToken ct)
    {
        var tag = await store.UpdateCatalogAsync(catalog =>
        {
            var name = CleanName(request.Name, MaxTagNameLength);
            if (catalog.Tags.Count >= MaxTags) throw new OrganizerValidationException($"En fazla {MaxTags} etiket olabilir.");
            EnsureTagIsFree(catalog.Tags, name);

            var created = new OrganizerTag(NewId(), name);
            return (catalog with { Tags = [.. catalog.Tags, created] }, created);
        }, ct);
        return Results.Created($"/api/organizer/tags/{tag.Id}", tag);
    }

    private static async Task<IResult> UpdateTagAsync(string id, TagRequest request, OrganizerStore store, CancellationToken ct)
    {
        var tag = await store.UpdateCatalogAsync(catalog =>
        {
            var existing = catalog.Tags.FirstOrDefault(t => t.Id == id) ?? throw new OrganizerNotFoundException();
            var name = CleanName(request.Name, MaxTagNameLength);
            EnsureTagIsFree(catalog.Tags.Where(t => t.Id != id), name);

            var updated = existing with { Name = name };
            return (catalog with { Tags = [.. catalog.Tags.Select(t => t.Id == id ? updated : t)] }, updated);
        }, ct);
        return Results.Ok(tag);
    }

    private static async Task<IResult> DeleteTagAsync(string id, OrganizerStore store, CancellationToken ct)
    {
        await store.UpdateCatalogAsync(catalog =>
        {
            if (catalog.Tags.All(t => t.Id != id)) throw new OrganizerNotFoundException();
            return (catalog with { Tags = [.. catalog.Tags.Where(t => t.Id != id)] }, 0);
        }, ct);
        return Results.NoContent();
    }

    /// <summary>The one place the catalog's failures become HTTP answers, for every endpoint in the group.</summary>
    private static async ValueTask<object?> TranslateErrorsAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        try
        {
            return await next(context);
        }
        catch (OrganizerValidationException ex)
        {
            return Problem(StatusCodes.Status400BadRequest, ex.Message);
        }
        catch (OrganizerNotFoundException ex)
        {
            return Problem(StatusCodes.Status404NotFound, ex.Message);
        }
        catch (JsonException ex)
        {
            // organizer.json exists but is not valid JSON; nothing was written, so the user can still repair or remove it.
            context.HttpContext.RequestServices.GetRequiredService<ILoggerFactory>()
                .CreateLogger(nameof(OrganizerEndpoints)).LogError(ex, "organizer.json could not be read");
            return Problem(StatusCodes.Status500InternalServerError, "Renk ve etiket listesi okunamadı.");
        }
    }

    private static string CleanName(string? raw, int maxLength)
    {
        var name = raw?.Trim() ?? "";
        if (name.Length == 0) throw new OrganizerValidationException("Ad boş olamaz.");
        if (name.Length > maxLength) throw new OrganizerValidationException($"Ad en fazla {maxLength} karakter olabilir.");
        return name;
    }

    private static string KnownTone(string? tone) =>
        tone is not null && ColorTones.All.Contains(tone) ? tone : throw new OrganizerValidationException("Bilinmeyen ton.");

    /// <param name="others">The colors this one must not clash with: all of them when creating, all but itself when editing.</param>
    private static void EnsureColorIsFree(IEnumerable<OrganizerColor> others, string name, string tone)
    {
        var colors = others.ToList();
        if (colors.Any(c => SameName(c.Name, name))) throw new OrganizerValidationException("Bu adda bir renk zaten var.");
        if (colors.Any(c => c.Tone == tone)) throw new OrganizerValidationException("Bu ton başka bir renkte kullanılıyor.");
    }

    private static void EnsureTagIsFree(IEnumerable<OrganizerTag> others, string name)
    {
        if (others.Any(t => SameName(t.Name, name))) throw new OrganizerValidationException("Bu adda bir etiket zaten var.");
    }

    private static bool SameName(string a, string b) => Turkish.Compare(a, b, CompareOptions.IgnoreCase) == 0;

    private static string NewId() => Guid.NewGuid().ToString("N");

    private static IResult Problem(int status, string detail) => Results.Problem(detail: detail, statusCode: status);
}
