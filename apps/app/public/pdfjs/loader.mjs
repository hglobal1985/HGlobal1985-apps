// 寰宇行動大學：App 內看 PDF 用（pdf.js，Apache-2.0）。用到才載入，載好放到 window.__hgPdf。
import * as pdf from "./pdf.min.mjs";
pdf.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
window.__hgPdf = pdf;
window.dispatchEvent(new Event("hg-pdf-ready"));
