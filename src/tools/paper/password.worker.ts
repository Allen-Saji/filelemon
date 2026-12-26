import createModule from "@neslinesli93/qpdf-wasm";
import wasm from "@neslinesli93/qpdf-wasm/dist/qpdf.wasm?url";

// One ephemeral filesystem per job. Never forward library diagnostics or arguments.
self.onmessage = async ({
  data,
}: {
  data: { file: File; password: string; protect: boolean };
}) => {
  try {
    const config = {
      locateFile: () => new URL(wasm, self.location.href).href,
      noInitialRun: true,
      print: () => {},
      printErr: () => {},
    };
    const q = await createModule(config);
    q.FS.mkdir("/input");
    q.FS.mount(
      q.WORKERFS,
      { blobs: [{ name: "document.pdf", data: data.file }] },
      "/input",
    );
    const input = "/input/document.pdf";
    const output = "/output.pdf";
    const args = data.protect
      ? [
          input,
          "--encrypt",
          "--user-password=" + data.password,
          "--owner-password=" + data.password,
          "--bits=256",
          "--",
          output,
        ]
      : ["--password=" + data.password, "--decrypt", input, output];
    const code = q.callMain(args);
    if (code !== 0 && code !== 3) throw new Error();
    const result = q.FS.readFile(output);
    if (!result.length) throw new Error();
    self.postMessage({ result });
  } catch {
    self.postMessage({ failed: true });
  }
};
