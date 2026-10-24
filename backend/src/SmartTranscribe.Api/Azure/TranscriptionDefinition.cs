using System.Text.Json.Nodes;
using SmartTranscribe.Api.Transcripts;

namespace SmartTranscribe.Api.Azure;

public static class TranscriptionDefinition
{
    public const string Model = "MAI-Transcribe-2";

    public static string Build(TranscriptionSettings settings)
    {
        var definition = new JsonObject
        {
            ["locales"] = new JsonArray("tr"),
            ["enhancedMode"] = new JsonObject
            {
                ["enabled"] = true,
                ["model"] = Model,
                ["modelOptions"] = new JsonObject
                {
                    ["timestamps"] = "segment",
                    ["transcribeStyle"] = settings.Style == TranscribeStyle.Verbatim ? "verbatim" : "clean",
                },
            },
        };
        if (settings.Diarization)
            definition["diarization"] = new JsonObject { ["enabled"] = true };
        if (settings.Phrases.Count > 0)
            definition["phraseList"] = new JsonObject { ["phrases"] = new JsonArray([.. settings.Phrases.Select(p => JsonValue.Create(p))]) };
        return definition.ToJsonString();
    }
}
