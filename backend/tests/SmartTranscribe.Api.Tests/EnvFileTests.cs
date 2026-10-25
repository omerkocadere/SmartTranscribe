namespace SmartTranscribe.Api.Tests;

public sealed class EnvFileTests : IDisposable
{
    private readonly string root = Directory.CreateTempSubdirectory("st-env-").FullName;

    public void Dispose() => Directory.Delete(root, true);

    [Fact]
    public void Finds_env_next_to_the_project_when_starting_from_its_bin_folder()
    {
        var project = Directory.CreateDirectory(Path.Combine(root, "backend", "src", "SmartTranscribe.Api")).FullName;
        var bin = Directory.CreateDirectory(Path.Combine(project, "bin", "Debug", "net10.0")).FullName;
        File.WriteAllText(Path.Combine(project, ".env"), "X=1");

        Assert.Equal(Path.Combine(project, ".env"), EnvFile.Find(bin));
    }

    [Fact]
    public void Returns_null_when_no_env_above()
        => Assert.Null(EnvFile.Find(Directory.CreateDirectory(Path.Combine(root, "a", "b")).FullName));
}
