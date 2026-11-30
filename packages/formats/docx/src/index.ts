// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
export { DOCX_FIDELITY, DOCX_MIME, docxExporter, exportDocx } from './export.js';
export { DEFAULT_FONTS, DEFAULT_LABELS, optionIssues, type DocxLabels, type DocxOptions, type HeaderFooter } from './options.js';
export { REDLINE_LIMITS, exportDocxRedline, exportProposalDocx, type DocxRedlineOptions, type RedlineInput } from './redline.js';
export { IMAGE_LIMITS, sniffImage, type DocxImageRequest, type ResolveImage } from './images.js';
export { DOCX_IMPORT_LOSSES, docxImporter, importDocx, type DocxComment, type DocxImportOptions, type DocxImportResult, type DocxPicture, type DocxTrackedChange, type StoreImage } from './import.js';
