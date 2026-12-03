// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
export { attachAnnotations, type AnnotationsHandle, type AttachAnnotationsOptions } from './attach.js';
export { defaultAnnotationLabels, resolveAnnotationLabels, type AnnotationLabels } from './labels.js';
export { mapPage, partsFromRange, placeAt, placeOnPage, type PageMap, type PartsResult } from './anchors.js';
export { blockOf, buildTextIndex, offsetOf, rangeOf, type TextIndex } from './text-index.js';
