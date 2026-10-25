namespace SmartTranscribe.Api;

public static class EnvFile
{
    /// <summary>
    /// Nearest .env at or above <paramref name="startDirectory"/>. Started from the app's bin folder this
    /// finds the project's .env no matter which folder `dotnet run` was launched from.
    /// </summary>
    public static string? Find(string startDirectory)
    {
        for (var dir = new DirectoryInfo(startDirectory); dir is not null; dir = dir.Parent)
        {
            var candidate = Path.Combine(dir.FullName, ".env");
            if (File.Exists(candidate)) return candidate;
        }
        return null;
    }
}
