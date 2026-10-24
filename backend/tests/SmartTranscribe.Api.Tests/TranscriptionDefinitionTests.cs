namespace SmartTranscribe.Api.Tests;

public class TranscriptionDefinitionTests
{
    [Fact]
    public void Definition_matches_spec_with_diarization_and_phrases()
    {
        var json = JsonNode.Parse(TranscriptionDefinition.Build(new(true, TranscribeStyle.Clean, ["Ünal Bey", "KuyumSmart"], null)))!;
        Assert.Equal("tr", json["locales"]![0]!.GetValue<string>());
        Assert.True(json["diarization"]!["enabled"]!.GetValue<bool>());
        Assert.True(json["enhancedMode"]!["enabled"]!.GetValue<bool>());
        Assert.Equal("MAI-Transcribe-2", json["enhancedMode"]!["model"]!.GetValue<string>());
        Assert.Equal("segment", json["enhancedMode"]!["modelOptions"]!["timestamps"]!.GetValue<string>());
        Assert.Equal("clean", json["enhancedMode"]!["modelOptions"]!["transcribeStyle"]!.GetValue<string>());
        Assert.Equal(["Ünal Bey", "KuyumSmart"], json["phraseList"]!["phrases"]!.AsArray().Select(n => n!.GetValue<string>()));
    }

    [Fact]
    public void Definition_omits_diarization_and_phraseList_when_off_or_empty()
    {
        var json = JsonNode.Parse(TranscriptionDefinition.Build(new(false, TranscribeStyle.Verbatim, [], null)))!.AsObject();
        Assert.False(json.ContainsKey("diarization"));
        Assert.False(json.ContainsKey("phraseList"));
        Assert.Equal("verbatim", json["enhancedMode"]!["modelOptions"]!["transcribeStyle"]!.GetValue<string>());
    }
}
