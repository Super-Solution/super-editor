// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 SUPER SOLUTION LABS INC
export type * from './types.js';
export { createDocument, createEditor } from './editor.js';
export { LIMITS, RETIRED_LIMIT, RETIRED_WARNING, parseDocument, safeUrl, serializeDocument, validateDocument, validateTransaction } from './validation.js';
export { AXIS_FORMATS, BLOCK_TYPES, CALLOUT_TONES, CHART_KINDS, CONTAINER_TYPES, HIGHLIGHTS, IMAGE_WIDTHS, LIST_STYLES, METRIC_TONES, OPERATION_TYPES, TABLE_ALIGNMENTS, isContainerType } from './constants.js';
export { clipText } from './text.js';
export { blockText, orderedBlocks, getBlock, childrenOf, ancestorsOf, descendantsOf, findBlocks, getOutline, type BlockSelector, type OutlineItem } from './query.js';
export { b, chart, op, runs, plainRuns, createBlockId, reservedIds, transaction, type BlockOptions, type TextInput, type Cell, type SeriesInput, type CategoryChartInput, type TransactionBuilder, type TransactionOptions } from './builders.js';
export { toMarkdown, fromMarkdown, toHTML, toPlainText, escapeHtml, chartFallback, chartTable, type MarkdownOptions, type FromMarkdownOptions, type HtmlOptions, type PlainTextOptions } from './markdown.js';
export { stats, countWords, type DocumentStats } from './stats.js';
export { diffDocuments, summarizeRevision, type DocumentDiff } from './diff.js';
export { reviewProposal, type ProposalChange, type ProposalReview, type ProposalStatus } from './proposal.js';
export { defaultHint, withHints, formatIssues } from './issues.js';
export { createReportService, validationFailure, type ReportService } from './service.js';
export { documentSchema, transactionSchema, emptyInputSchema, historyInputSchema, transactionInputSchema } from './schemas.js';
export { TEMPLATES, TEMPLATE_KINDS, arbitrageTemplate, blankTemplate, comparisonTemplate, createTemplate, equityTemplate, isTemplateKind, listTemplates, macroTemplate, portfolioTemplate, strategyTemplate, templateTitle, type TemplateFunction, type TemplateInfo, type TemplateKind, type TemplateOptions } from './templates.js';
export { AGENT_ACTIONS, TRANSPORT_LIMITS, getAgentAction, runAgentAction, runAgentActionAsync, type AgentAction, type AgentActionContext, type AgentActionInputs, type AgentActionName, type AgentActionOutputs, type WriteControls, type AgentActionResult, type AgentFailure, type AgentWriteSuccess, type BlockBrief, type TouchedBlock } from './actions.js';
export { PROPOSAL_LIMITS, createProposalBox, proposalActions, type ProposalBox, type ProposalBoxOptions, type ProposalRecord, type ProposalState } from './proposals.js';
export { ANNOTATION_LIMITS, annotationActions, annotationActionsFor, createAnnotationBox, dropClip, markClipSent, pendingAnnotationClip, findQuote, locateAnnotation, normalizeQuoteText, type AddAnnotationInput, type AnchorState, type AnnotationBox, type AnnotationClipLike, type AnnotationBoxOptions, type AnnotationFilter, type AnnotationPart, type AnnotationPartInput, type AnnotationRecord, type AnnotationReply, type AnnotationResult, type AnnotationStatus, type LocatedPart } from './annotations.js';
export { FIELD_KINDS, FIELD_LIMITS, type BlankCandidate, type FieldBox, type FieldBoxOptions, type FieldFilter, type FieldInput, type FieldKind, type FieldPlace, type FieldProgress, type FieldRecord, type FieldResult, type FieldSkip, type FieldState, type FieldWrite, type FieldWriteCondition, type ScanOptions } from './fields-types.js';
export { BLANK_PATTERNS, guessFieldKind, locateFields, placeFields, scanBlanks } from './fields-text.js';
export { createFieldBox } from './fields.js';
export { fieldActions, fieldActionsFor } from './fields-actions.js';
export { SUGGESTION_LIMITS, previewSuggestions, type SuggestionInput, type SuggestionPlacement, type SuggestionPreview, type SuggestionStatus } from './suggestions.js';
export { FORMAT_EXPORT_BYTES, formatActions, resolveActions, runTransportAction, type ActionTable, type TransportAction } from './transport-actions.js';
export { applyToDocument, createMemoryStore, createStoreService, isPromiseLike, openSnapshot, type AsyncReportService, type DocumentStore, type SaveResult, type ServiceSnapshot, type StoreServiceOptions } from './store.js';
export { DOCUMENT_FEATURES, WARNING_BLOCKS, chartRowsWarning, checkDocument, createFormatRegistry, lossWarnings, scanFeatures, unknownOptionIssues, type DocumentFeature, type ExportResult, type Exporter, type FeatureUse, type Fidelity, type FidelityTable, type FormatCapability, type FormatInfo, type FormatRegistry, type FormatWarning, type ImportBaseOptions, type ImportResult, type Importer, type SyncExporter, type SyncImporter } from './formats.js';
export { HTML_FIDELITY, MARKDOWN_FIDELITY, MARKDOWN_LOSSES, TEXT_FIDELITY, htmlExporter, markdownExporter, markdownImporter, textFormatExporter, type MarkdownImportOptions } from './formats-builtin.js';
