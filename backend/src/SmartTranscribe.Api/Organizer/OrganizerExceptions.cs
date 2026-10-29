namespace SmartTranscribe.Api.Organizer;

/// <summary>
/// Thrown from inside a catalog change so nothing is written; the endpoints turn the message (Turkish, shown to the user) into a 400.
/// </summary>
public sealed class OrganizerValidationException(string message) : Exception(message);

/// <summary>Same idea for an id that is not in the catalog; becomes a 404.</summary>
public sealed class OrganizerNotFoundException() : Exception("Bulunamadı.");
