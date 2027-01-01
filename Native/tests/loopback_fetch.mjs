// Windows can allocate a busy source port for a new loopback socket. Only
// repeat a read whose connect failed before dispatch. Keep its original
// signal and deadline. Writes and ambiguous transport errors always fail.
export async function loopbackFetch(url, options = {}) {
  try {
    return await fetch(url, options);
  } catch (error) {
    const cause = error.cause;
    if (process.platform !== 'win32' || (options.method ?? 'GET') !== 'GET' ||
        options.body != null || options.signal?.aborted ||
        cause?.syscall !== 'connect' || cause.code !== 'EADDRINUSE' ||
        cause.address !== '127.0.0.1') throw error;
    const target = new URL(url);
    if (target.protocol !== 'http:' || target.hostname !== cause.address ||
        Number(target.port) !== cause.port) throw error;
    console.warn('Loopback GET hit EADDRINUSE before dispatch. Opening one fresh connection.');
    return fetch(url, options);
  }
}
