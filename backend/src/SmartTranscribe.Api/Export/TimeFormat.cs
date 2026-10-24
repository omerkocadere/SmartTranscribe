using System.Globalization;

namespace SmartTranscribe.Api.Export;

public static class TimeFormat
{
    /// <summary>"00:03:12" — hours are always shown so long recordings line up.</summary>
    public static string Clock(long ms)
    {
        var t = TimeSpan.FromMilliseconds(ms);
        return string.Create(CultureInfo.InvariantCulture, $"{(int)t.TotalHours:00}:{t.Minutes:00}:{t.Seconds:00}");
    }

    /// <summary>"00:03:12,450" as SubRip requires.</summary>
    public static string Srt(long ms)
    {
        var t = TimeSpan.FromMilliseconds(ms);
        return string.Create(CultureInfo.InvariantCulture, $"{(int)t.TotalHours:00}:{t.Minutes:00}:{t.Seconds:00},{t.Milliseconds:000}");
    }
}
