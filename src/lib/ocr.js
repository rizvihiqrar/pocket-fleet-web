// On-device OCR with tesseract.js. Engine, worker and language data come from the app's own
// files (public/ocr), never a CDN. `paths` differ between the browser and the Node test harness.
import { createWorker } from 'tesseract.js';

export async function createOcr(paths) {
  const opts = { langPath: paths.langPath, gzip: true, workerBlobURL: false, cacheMethod: 'none' };
  if (paths.workerPath) opts.workerPath = paths.workerPath;
  if (paths.corePath) opts.corePath = paths.corePath;
  const worker = await createWorker('eng', 1, opts);
  await worker.setParameters({ tessedit_pageseg_mode: '11', user_defined_dpi: '150' });
  return {
    // `input` is whatever tesseract accepts here: a canvas in the browser, a PNG buffer in Node.
    // Two reading modes: sparse text finds tilted and scattered words, block mode reads small
    // level print (like the toy number) better. Both texts go to the parser.
    async read(input) {
      let text = '';
      for (const mode of ['11', '6']) {
        await worker.setParameters({ tessedit_pageseg_mode: mode });
        const { data } = await worker.recognize(input);
        text += (data.text || '') + '\n';
      }
      return text;
    },
    terminate: () => worker.terminate(),
  };
}
