using System.Threading.Channels;

namespace SmartTranscribe.Api.Jobs;

public sealed class TranscriptionQueue
{
    private readonly Channel<Guid> channel = Channel.CreateUnbounded<Guid>(new UnboundedChannelOptions { SingleReader = true });

    public void Enqueue(Guid id) => channel.Writer.TryWrite(id);

    public bool TryRead(out Guid id) => channel.Reader.TryRead(out id);

    public IAsyncEnumerable<Guid> ReadAllAsync(CancellationToken ct) => channel.Reader.ReadAllAsync(ct);
}
