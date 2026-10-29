namespace SmartTranscribe.Api.Organizer;

/// <summary>What a recording may be given, shared by the single and the bulk endpoints so both answer alike.</summary>
public static class OrganizationRules
{
    public const int MaxNoteLength = 2000;

    /// <returns>The Turkish message to show the user, or null when <paramref name="colorId"/>, <paramref name="tagIds"/> and <paramref name="note"/> are acceptable.</returns>
    public static string? Check(OrganizerCatalog catalog, string? colorId, IEnumerable<string> tagIds, string? note)
    {
        if (colorId is not null && catalog.Colors.All(c => c.Id != colorId)) return "Bilinmeyen renk.";

        var known = catalog.Tags.Select(t => t.Id).ToHashSet();
        if (tagIds.Any(id => !known.Contains(id))) return "Bilinmeyen etiket.";

        if (note is { Length: > MaxNoteLength }) return $"Not en fazla {MaxNoteLength} karakter olabilir.";
        return null;
    }
}
