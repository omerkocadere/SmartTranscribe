namespace SmartTranscribe.Api.Options;

public sealed class StorageOptions
{
    public const string Section = "Storage";

    /// <summary>Data folder, relative to the content root unless absolute.</summary>
    public string Root { get; set; } = "../../../data";

    public string ResolveRoot(IHostEnvironment env) => Path.GetFullPath(Path.Combine(env.ContentRootPath, Root));
}
