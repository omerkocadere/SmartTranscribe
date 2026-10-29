namespace SmartTranscribe.Api.Organizer;

/// <param name="Tone">A key from <see cref="ColorTones.All"/>, never a hex value; the UI owns the palette.</param>
public sealed record OrganizerColor(string Id, string Name, string Tone);

public sealed record OrganizerTag(string Id, string Name);

/// <summary>The user's colors (ordered, order = importance) and tags, shared by every recording.</summary>
public sealed record OrganizerCatalog(IReadOnlyList<OrganizerColor> Colors, IReadOnlyList<OrganizerTag> Tags);

/// <summary>What one recording carries; ids that are no longer in the catalog are ignored on read.</summary>
public sealed record RecordingOrganization(string? ColorId, IReadOnlyList<string> TagIds, string Note)
{
    public static RecordingOrganization Empty { get; } = new(null, [], "");
}

public static class ColorTones
{
    public static IReadOnlyList<string> All { get; } =
        ["red", "orange", "yellow", "lime", "green", "cyan", "blue", "violet", "pink", "gray"];
}
