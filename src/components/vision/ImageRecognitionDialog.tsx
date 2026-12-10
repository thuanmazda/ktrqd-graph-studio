import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Camera,
  Check,
  CirclePlus,
  ImagePlus,
  Loader2,
  MousePointer2,
  Plus,
  RotateCcw,
  Settings,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { formatWeight } from '@/engine';
import type { GraphEdge, GraphNode } from '@/engine/types';
import { useI18n } from '@/i18n/useI18n';
import { cn } from '@/lib/utils';
import { useGraphStore } from '@/store/useGraphStore';
import {
  DEFAULT_BASE_URL_BY_MODE,
  DEFAULT_MODEL_BY_MODE,
  DEFAULT_PREPROCESS_OPTIONS,
  extractImageDataFromElement,
  generateSampleHandDrawnGraphDataUrl,
  maskApiKey,
  preprocessImageToBinary,
  recognizeGraphOffline,
  recognizeGraphWithAI,
  renderBinaryToDataUrl,
  type PreprocessOptions,
  type RecognitionResult,
  type RecognizedEdge,
  type RecognizedNode,
  type VisionProviderConfig,
  type VisionProviderMode,
} from '@/vision';
import { computeEdgeGeometries } from '@/components/canvas/edgeGeometry';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export interface ImageRecognitionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenSettings?: () => void;
}

type WizardStep = 1 | 2 | 3;
type EngineTab = 'offline' | 'ai';
type DirectedHint = 'auto' | 'directed' | 'undirected';
type OverlayTool = 'select' | 'add-edge' | 'add-node' | 'delete';

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = src;
  });
}

function getMimeFromDataUrl(dataUrl: string): string {
  const m = dataUrl.match(/^data:([^;]+);base64,/i);
  return m?.[1] ?? 'image/png';
}

async function normalizeImageForAiVision(
  srcDataUrl: string,
  mimeType: 'image/png' | 'image/jpeg' = 'image/png',
): Promise<{ dataUrl: string; mimeType: string }> {
  const img = await loadImageElement(srcDataUrl);
  const srcW = img.naturalWidth || img.width || 760;
  const srcH = img.naturalHeight || img.height || 460;
  const scale = Math.min(1, 1600 / Math.max(1, srcW, srcH));
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { dataUrl: srcDataUrl, mimeType: getMimeFromDataUrl(srcDataUrl) };
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  const dataUrl =
    mimeType === 'image/jpeg'
      ? canvas.toDataURL('image/jpeg', 0.95)
      : canvas.toDataURL('image/png');
  return { dataUrl, mimeType };
}

export function ImageRecognitionDialog({
  open,
  onOpenChange,
  onOpenSettings,
}: ImageRecognitionDialogProps) {
  const { t, language } = useI18n();
  const isVi = language === 'vi';

  const visionConfig = useGraphStore((s) => s.visionConfig);
  const setVisionConfig = useGraphStore((s) => s.setVisionConfig);
  const setGraph = useGraphStore((s) => s.setGraph);
  const setTraceImage = useGraphStore((s) => s.setTraceImage);

  const [step, setStep] = useState<WizardStep>(1);
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [imageSize, setImageSize] = useState<{ w: number; h: number }>({
    w: 760,
    h: 460,
  });
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  // Webcam state
  const [webcamActive, setWebcamActive] = useState(false);
  const [webcamError, setWebcamError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Step 2: Recognition config & progress
  const [engineTab, setEngineTab] = useState<EngineTab>('offline');
  const [showQuickKeyForm, setShowQuickKeyForm] = useState(false);
  const [quickDraft, setQuickDraft] = useState<VisionProviderConfig>(visionConfig);
  const [prepOpts, setPrepOpts] = useState<PreprocessOptions>({
    ...DEFAULT_PREPROCESS_OPTIONS,
  });
  const [directedHint, setDirectedHint] = useState<DirectedHint>('auto');
  const [binaryPreviewUrl, setBinaryPreviewUrl] = useState<string | null>(null);
  const [isRecognizing, setIsRecognizing] = useState(false);
  const [progressValue, setProgressValue] = useState(0);
  const [progressLabel, setProgressLabel] = useState('');
  const [recognizeError, setRecognizeError] = useState<string | null>(null);

  // Step 3: Draft graph & interactive trace overlay
  const [draftNodes, setDraftNodes] = useState<RecognizedNode[]>([]);
  const [draftEdges, setDraftEdges] = useState<RecognizedEdge[]>([]);
  const [draftDirected, setDraftDirected] = useState(true);
  const [draftWarnings, setDraftWarnings] = useState<string[]>([]);
  const [engineUsed, setEngineUsed] = useState<string>('');
  const [overlayImageOpacity, setOverlayImageOpacity] = useState(55);
  const [keepTraceBackground, setKeepTraceBackground] = useState(true);

  const [overlayTool, setOverlayTool] = useState<OverlayTool>('select');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [pendingEdgeFrom, setPendingEdgeFrom] = useState<string | null>(null);
  const [inlineWeightEdit, setInlineWeightEdit] = useState<{
    edgeId: string;
    x: number;
    y: number;
    value: string;
  } | null>(null);

  const overlaySvgRef = useRef<SVGSVGElement | null>(null);
  const dragOverlayNodeRef = useRef<{
    id: string;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  const stopWebcam = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setWebcamActive(false);
  }, []);

  // Cleanup webcam when closing dialog
  useEffect(() => {
    if (!open) {
      stopWebcam();
    }
  }, [open, stopWebcam]);

  useEffect(() => {
    return () => stopWebcam();
  }, [stopWebcam]);

  const loadSelectedImage = useCallback(
    async (dataUrl: string, autoAdvance = true) => {
      try {
        const img = await loadImageElement(dataUrl);
        const maxSide = Math.max(img.naturalWidth || 760, img.naturalHeight || 460);
        const scale = Math.min(1, 860 / Math.max(1, maxSide));
        setImageSize({
          w: Math.max(200, Math.round((img.naturalWidth || 760) * scale)),
          h: Math.max(160, Math.round((img.naturalHeight || 460) * scale)),
        });
        setImageDataUrl(dataUrl);
        setRecognizeError(null);
        setBinaryPreviewUrl(null);
        stopWebcam();
        if (autoAdvance) {
          setStep(2);
        }
      } catch {
        toast.error(isVi ? 'Không thể đọc ảnh đã chọn' : 'Could not load image');
      }
    },
    [isVi, stopWebcam],
  );

  const handleFile = useCallback(
    (file: File | null | undefined) => {
      if (!file) return;
      if (!file.type.startsWith('image/')) {
        toast.error(isVi ? 'Vui lòng chọn tệp ảnh PNG/JPG' : 'Please select an image file');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          void loadSelectedImage(reader.result, true);
        }
      };
      reader.readAsDataURL(file);
    },
    [isVi, loadSelectedImage],
  );

  // Ctrl+V clipboard paste listener while dialog is open
  useEffect(() => {
    if (!open) return;
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            handleFile(blob);
            toast.success(isVi ? 'Đã dán ảnh từ bộ nhớ tạm' : 'Pasted image from clipboard');
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleFile, isVi, open]);

  // Live binary preview thumbnail in Step 2 (Offline tab)
  useEffect(() => {
    if (!open || step !== 2 || engineTab !== 'offline' || !imageDataUrl) {
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const img = await loadImageElement(imageDataUrl);
        if (cancelled) return;
        const { data, width, height } = extractImageDataFromElement(img, 560);
        const binary = preprocessImageToBinary(data, width, height, prepOpts);
        const preview = renderBinaryToDataUrl(binary, width, height);
        if (!cancelled) {
          setBinaryPreviewUrl(preview);
        }
      } catch {
        // Ignore preview failure
      }
    }, 80);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [engineTab, imageDataUrl, open, prepOpts, step]);

  async function startWebcam() {
    setWebcamError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setWebcamError(
        isVi
          ? 'Trình duyệt không hỗ trợ truy cập camera.'
          : 'Camera API is not supported in this browser.',
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setWebcamActive(true);
      window.requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      });
    } catch (err) {
      setWebcamError(
        err instanceof Error
          ? err.message
          : isVi
            ? 'Không thể mở camera'
            : 'Failed to access webcam',
      );
    }
  }

  function captureWebcamSnapshot() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/png');
    void loadSelectedImage(dataUrl, true);
  }

  function handleUseSampleHandDrawn() {
    const sampleUrl = generateSampleHandDrawnGraphDataUrl();
    if (!sampleUrl) return;
    void loadSelectedImage(sampleUrl, true);
    toast.success(
      isVi ? 'Đã nạp ảnh vẽ tay mẫu' : 'Loaded sample hand-drawn graph',
    );
  }

  const aiConfigured = useMemo(() => {
    if (visionConfig.mode === 'offline') return false;
    if (visionConfig.mode === 'server-proxy' || visionConfig.mode === 'ollama') {
      return true;
    }
    return Boolean(visionConfig.apiKey.trim());
  }, [visionConfig]);

  useEffect(() => {
    if (open) {
      setQuickDraft(visionConfig);
      setEngineTab(aiConfigured ? 'ai' : 'offline');
      setShowQuickKeyForm(false);
    }
  }, [open, aiConfigured, visionConfig]);

  const applyRecognitionResult = useCallback(
    (res: RecognitionResult) => {
      const sx = imageSize.w / Math.max(1, res.imageWidth);
      const sy = imageSize.h / Math.max(1, res.imageHeight);

      const scaledNodes: RecognizedNode[] = res.nodes.map((n) => ({
        ...n,
        x: Math.round(n.x * sx),
        y: Math.round(n.y * sy),
        radius: Math.max(16, Math.min(28, Math.round(n.radius * Math.min(sx, sy)))),
      }));

      setDraftNodes(scaledNodes);
      setDraftEdges(res.edges.map((e) => ({ ...e })));
      setDraftDirected(res.directed);
      setDraftWarnings(res.warnings);
      setEngineUsed(res.engineUsed);
      if (res.binaryPreviewDataUrl) {
        setBinaryPreviewUrl(res.binaryPreviewDataUrl);
      }
      setSelectedNodeId(null);
      setSelectedEdgeId(null);
      setPendingEdgeFrom(null);
      setInlineWeightEdit(null);
      setOverlayTool('select');
      setStep(3);
    },
    [imageSize.h, imageSize.w],
  );

  async function runRecognition() {
    if (!imageDataUrl) return;
    setIsRecognizing(true);
    setRecognizeError(null);
    setProgressValue(5);
    setProgressLabel(t.vision.detecting);

    const directedOpt =
      directedHint === 'auto' ? undefined : directedHint === 'directed';

    try {
      if (engineTab === 'offline') {
        const img = await loadImageElement(imageDataUrl);
        const result = await recognizeGraphOffline(
          img,
          { ...prepOpts, directed: directedOpt },
          (prog, status) => {
            setProgressValue(Math.round(prog * 100));
            setProgressLabel(status);
          },
        );
        applyRecognitionResult(result);
      } else {
        setProgressValue(35);
        setProgressLabel(
          isVi ? 'Đang gửi ảnh tới AI Vision...' : 'Sending image to AI Vision...',
        );
        const normalizedPng = await normalizeImageForAiVision(imageDataUrl, 'image/png');
        let result: RecognitionResult;
        try {
          result = await recognizeGraphWithAI(
            normalizedPng.dataUrl,
            normalizedPng.mimeType,
            visionConfig,
            directedOpt,
          );
        } catch (aiErr) {
          const errMsg = aiErr instanceof Error ? aiErr.message : String(aiErr);
          if (/422|media could not be screened/i.test(errMsg)) {
            const normalizedJpeg = await normalizeImageForAiVision(
              imageDataUrl,
              'image/jpeg',
            );
            result = await recognizeGraphWithAI(
              normalizedJpeg.dataUrl,
              normalizedJpeg.mimeType,
              visionConfig,
              directedOpt,
            );
          } else {
            throw aiErr;
          }
        }
        setProgressValue(100);
        applyRecognitionResult(result);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setRecognizeError(msg);
      toast.error(msg);
    } finally {
      setIsRecognizing(false);
    }
  }

  // Interactive Step 3 SVG coordinate helper
  const toOverlayCoords = (clientX: number, clientY: number) => {
    const svg = overlaySvgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * imageSize.w;
    const y = ((clientY - rect.top) / Math.max(1, rect.height)) * imageSize.h;
    return {
      x: Math.max(16, Math.min(imageSize.w - 16, Math.round(x))),
      y: Math.max(16, Math.min(imageSize.h - 16, Math.round(y))),
    };
  };

  const overlayGraphNodes: GraphNode[] = useMemo(
    () =>
      draftNodes.map((n) => ({
        id: n.id,
        label: n.label,
        x: n.x,
        y: n.y,
      })),
    [draftNodes],
  );

  const overlayGraphEdges: GraphEdge[] = useMemo(
    () =>
      draftEdges.map((e) => ({
        id: e.id,
        source: e.from,
        target: e.to,
        weight: e.weight,
      })),
    [draftEdges],
  );

  const overlayGeometries = useMemo(
    () =>
      computeEdgeGeometries(
        overlayGraphNodes,
        overlayGraphEdges,
        draftDirected,
        20,
      ),
    [draftDirected, overlayGraphEdges, overlayGraphNodes],
  );

  const nodeLabelMap = useMemo(
    () => new Map(draftNodes.map((n) => [n.id, n.label])),
    [draftNodes],
  );

  const lowConfidenceCount = useMemo(
    () =>
      draftNodes.filter((n) => n.confidence < 0.7).length +
      draftEdges.filter((e) => e.confidence < 0.7).length,
    [draftEdges, draftNodes],
  );

  function addDraftNode(x: number, y: number) {
    const existingIds = new Set(draftNodes.map((n) => n.id));
    let idx = 1;
    while (existingIds.has(String(idx))) idx += 1;
    const id = String(idx);
    const created: RecognizedNode = {
      id,
      label: id,
      x,
      y,
      radius: 22,
      confidence: 1,
    };
    setDraftNodes((prev) => [...prev, created]);
    setSelectedNodeId(id);
  }

  function deleteDraftNode(nodeId: string) {
    setDraftNodes((prev) => prev.filter((n) => n.id !== nodeId));
    setDraftEdges((prev) =>
      prev.filter((e) => e.from !== nodeId && e.to !== nodeId),
    );
    if (selectedNodeId === nodeId) setSelectedNodeId(null);
  }

  function addDraftEdge(fromId: string, toId: string) {
    const existing = new Set(draftEdges.map((e) => e.id));
    let idx = draftEdges.length + 1;
    while (existing.has(`e${idx}`)) idx += 1;
    const edgeId = `e${idx}`;
    const newEdge: RecognizedEdge = {
      id: edgeId,
      from: fromId,
      to: toId,
      weight: 1,
      directed: draftDirected,
      confidence: 1,
    };
    setDraftEdges((prev) => [...prev, newEdge]);
    setSelectedEdgeId(edgeId);

    const u = draftNodes.find((n) => n.id === fromId);
    const v = draftNodes.find((n) => n.id === toId);
    if (u && v) {
      setInlineWeightEdit({
        edgeId,
        x: (u.x + v.x) / 2,
        y: (u.y + v.y) / 2,
        value: '1',
      });
    }
  }

  function flipDraftEdge(edgeId: string) {
    setDraftEdges((prev) =>
      prev.map((e) =>
        e.id === edgeId ? { ...e, from: e.to, to: e.from } : e,
      ),
    );
  }

  function updateDraftEdgeWeight(edgeId: string, rawVal: string) {
    const parsed = Number(rawVal);
    if (!Number.isFinite(parsed)) return;
    setDraftEdges((prev) =>
      prev.map((e) =>
        e.id === edgeId ? { ...e, weight: parsed, confidence: 1 } : e,
      ),
    );
  }

  function deleteDraftEdge(edgeId: string) {
    setDraftEdges((prev) => prev.filter((e) => e.id !== edgeId));
    if (selectedEdgeId === edgeId) setSelectedEdgeId(null);
    if (inlineWeightEdit?.edgeId === edgeId) setInlineWeightEdit(null);
  }

  function handleImportToMainCanvas() {
    if (draftNodes.length === 0) {
      toast.error(
        isVi
          ? 'Chưa có đỉnh nào để áp dụng vào bản vẽ chính'
          : 'No vertices to apply to main canvas',
      );
      return;
    }

    const nodes: GraphNode[] = draftNodes.map((n) => ({
      id: n.id,
      label: n.label.trim() || n.id,
      x: Math.round(n.x),
      y: Math.round(n.y),
    }));

    const validNodeIds = new Set(nodes.map((n) => n.id));
    const edges: GraphEdge[] = draftEdges
      .filter((e) => validNodeIds.has(e.from) && validNodeIds.has(e.to))
      .map((e, i) => ({
        id: e.id || `e-${e.from}-${e.to}-${i + 1}`,
        source: e.from,
        target: e.to,
        weight: e.weight,
        capacity: e.weight,
      }));

    const sourceId = nodes[0]?.id ?? '';
    const sinkId = nodes[nodes.length - 1]?.id ?? sourceId;

    setGraph({
      id: 'vision-import',
      name: isVi ? 'Đồ thị nhận diện từ ảnh' : 'Scanned Graph',
      directed: draftDirected,
      nodes,
      edges,
      sourceId,
      sinkId,
    });

    if (keepTraceBackground && imageDataUrl) {
      setTraceImage(imageDataUrl, 0.35);
    } else {
      setTraceImage(null);
    }

    toast.success(
      isVi
        ? `Đã nhập ${nodes.length} đỉnh và ${edges.length} cung vào bản vẽ chính`
        : `Imported ${nodes.length} vertices and ${edges.length} edges`,
    );
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92vh] flex-col gap-3 overflow-hidden sm:max-w-5xl">
        <DialogHeader className="shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <div>
              <DialogTitle className="flex items-center gap-2">
                <Wand2 className="size-4 text-primary" />
                <span>{t.vision.title}</span>
              </DialogTitle>
              <DialogDescription className="mt-1">
                {t.vision.subtitle}
              </DialogDescription>
            </div>

            {/* 3-Step Indicator */}
            <div className="flex items-center gap-1.5 text-xs">
              {(
                [
                  { id: 1, label: isVi ? '1. Chọn ảnh' : '1. Input' },
                  { id: 2, label: isVi ? '2. Nhận diện' : '2. Recognize' },
                  { id: 3, label: isVi ? '3. Kiểm tra & Chỉnh' : '3. Trace & Verify' },
                ] as const
              ).map((item) => {
                const clickable =
                  item.id === 1 ||
                  (item.id === 2 && Boolean(imageDataUrl)) ||
                  (item.id === 3 && draftNodes.length > 0);
                const active = step === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={!clickable}
                    onClick={() => clickable && setStep(item.id)}
                    className={cn(
                      'rounded-full border px-2.5 py-1 font-medium transition-colors',
                      active
                        ? 'border-primary bg-primary text-primary-foreground'
                        : clickable
                          ? 'bg-muted/50 text-foreground hover:bg-muted'
                          : 'cursor-not-allowed opacity-45',
                    )}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
        </DialogHeader>

        {/* STEP 1: INPUT */}
        {step === 1 && (
          <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto py-1 md:grid-cols-3">
            {/* Drag-and-drop / File / Paste Zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingFile(true);
              }}
              onDragLeave={() => setIsDraggingFile(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingFile(false);
                handleFile(e.dataTransfer.files?.[0]);
              }}
              className={cn(
                'flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-6 text-center transition-colors md:col-span-2',
                isDraggingFile
                  ? 'border-primary bg-primary/5'
                  : 'border-border bg-muted/20 hover:bg-muted/35',
              )}
            >
              {webcamActive ? (
                <div className="flex w-full flex-col items-center gap-3">
                  <div className="relative w-full max-w-lg overflow-hidden rounded-lg border bg-black">
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      className="max-h-72 w-full object-contain"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <Button type="button" onClick={captureWebcamSnapshot} className="gap-1.5">
                      <Camera className="size-4" />
                      <span>{isVi ? 'Chụp ảnh' : 'Capture Snapshot'}</span>
                    </Button>
                    <Button type="button" variant="outline" onClick={stopWebcam}>
                      <X className="size-4" />
                      <span>{t.vision.cancel}</span>
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <Upload className="size-6" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-medium">{t.vision.dropzoneHint}</p>
                    <p className="text-xs text-muted-foreground">{t.vision.pasteHint}</p>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      handleFile(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => fileInputRef.current?.click()}
                      className="gap-1.5"
                    >
                      <ImagePlus className="size-4" />
                      <span>{t.vision.uploadImage}</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => void startWebcam()}
                      className="gap-1.5"
                    >
                      <Camera className="size-4" />
                      <span>{isVi ? 'Chụp từ Webcam' : 'Webcam Capture'}</span>
                    </Button>
                  </div>
                  {webcamError && (
                    <p className="text-xs text-destructive">{webcamError}</p>
                  )}
                </>
              )}
            </div>

            {/* Quick Sample + Existing Preview Card */}
            <div className="flex flex-col justify-between gap-3 rounded-xl border bg-card p-4">
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Sparkles className="size-4 text-amber-500" />
                  <span>{isVi ? 'Thử nghiệm tức thì' : 'Instant Demo'}</span>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {isVi
                    ? 'Chưa có sẵn ảnh chụp? Tạo ngay một ảnh đồ thị vẽ tay có hướng và trọng số để kiểm thử bộ nhận diện Offline CV + OCR.'
                    : 'No photo handy? Generate a synthetic hand-drawn weighted directed graph to test Offline CV + OCR immediately.'}
                </p>
                <Button
                  type="button"
                  onClick={handleUseSampleHandDrawn}
                  className="w-full gap-2"
                >
                  <Wand2 className="size-4" />
                  <span>
                    {isVi
                      ? 'Dùng ảnh vẽ tay mẫu để thử nhanh'
                      : 'Use Sample Hand-Drawn Graph'}
                  </span>
                </Button>
              </div>

              {imageDataUrl && (
                <div className="space-y-2 border-t pt-3">
                  <p className="text-xs font-medium text-muted-foreground">
                    {isVi ? 'Ảnh hiện tại' : 'Current Image'}
                  </p>
                  <img
                    src={imageDataUrl}
                    alt="Selected graph"
                    className="h-28 w-full rounded-md border bg-muted/20 object-contain"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="w-full"
                    onClick={() => setStep(2)}
                  >
                    {isVi ? 'Tiếp tục Bước 2 →' : 'Continue to Step 2 →'}
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* STEP 2: RECOGNIZE */}
        {step === 2 && imageDataUrl && (
          <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto py-1 md:grid-cols-2">
            {/* Left: Original + Binary Preview */}
            <div className="flex flex-col gap-3 rounded-xl border bg-muted/15 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-muted-foreground">
                  {isVi ? 'Ảnh đầu vào & Tiền xử lý' : 'Source & Preprocessed Binary'}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => setStep(1)}
                >
                  {isVi ? 'Đổi ảnh khác' : 'Change Image'}
                </Button>
              </div>

              <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2">
                <div className="space-y-1">
                  <span className="text-[11px] text-muted-foreground">
                    {isVi ? 'Ảnh gốc' : 'Original'}
                  </span>
                  <div className="flex h-48 items-center justify-center overflow-hidden rounded-lg border bg-background p-1">
                    <img
                      src={imageDataUrl}
                      alt="Input graph"
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="text-[11px] text-muted-foreground">
                    {isVi ? 'Ảnh nhị phân (CV Preview)' : 'Binary Threshold Preview'}
                  </span>
                  <div className="flex h-48 items-center justify-center overflow-hidden rounded-lg border bg-white p-1">
                    {binaryPreviewUrl ? (
                      <img
                        src={binaryPreviewUrl}
                        alt="Binary preview"
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        {isVi ? 'Đang tạo xem trước...' : 'Rendering preview...'}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Graph Direction Hint */}
              <div className="flex items-center justify-between rounded-lg border bg-background px-3 py-2 text-xs">
                <span className="font-medium">
                  {isVi ? 'Kiểu đồ thị' : 'Graph Direction'}
                </span>
                <div className="flex items-center gap-1">
                  {(
                    [
                      { id: 'auto', label: isVi ? 'Tự phát hiện' : 'Auto' },
                      { id: 'directed', label: t.canvas.directed },
                      { id: 'undirected', label: t.canvas.undirected },
                    ] as const
                  ).map((opt) => (
                    <Button
                      key={opt.id}
                      type="button"
                      size="xs"
                      variant={directedHint === opt.id ? 'default' : 'ghost'}
                      onClick={() => setDirectedHint(opt.id)}
                    >
                      {opt.label}
                    </Button>
                  ))}
                </div>
              </div>
            </div>

            {/* Right: Engine Selection (Offline CV vs AI Vision) */}
            <div className="flex flex-col justify-between gap-3 rounded-xl border bg-card p-4">
              <Tabs
                value={engineTab}
                onValueChange={(v) => setEngineTab(v as EngineTab)}
                className="w-full"
              >
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="offline">
                    {isVi ? 'Offline CV + OCR (100%)' : 'Offline CV + OCR'}
                  </TabsTrigger>
                  <TabsTrigger value="ai">{t.vision.modeAi}</TabsTrigger>
                </TabsList>

                <TabsContent value="offline" className="mt-3 space-y-4">
                  <p className="text-xs text-muted-foreground">
                    {t.vision.modeOfflineDesc}
                  </p>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <Label>{t.vision.binarizeThreshold} (Bias)</Label>
                      <span className="font-mono text-muted-foreground">
                        {prepOpts.thresholdBias > 0
                          ? `+${prepOpts.thresholdBias}`
                          : prepOpts.thresholdBias}
                      </span>
                    </div>
                    <Slider
                      min={-30}
                      max={30}
                      step={1}
                      value={[prepOpts.thresholdBias]}
                      onValueChange={([v]) =>
                        setPrepOpts((p) => ({ ...p, thresholdBias: v ?? 0 }))
                      }
                    />
                  </div>

                  <div className="grid gap-2.5">
                    <div className="flex items-center justify-between rounded-lg border px-3 py-2">
                      <div>
                        <p className="text-xs font-medium">
                          {isVi ? 'Khử nhiễu hạt nhỏ (Denoise)' : 'Denoise'}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {isVi
                            ? 'Loại bỏ chấm nhiễu 1-2px khi chụp ảnh giấy'
                            : 'Remove isolated 1-2px speckles'}
                        </p>
                      </div>
                      <Switch
                        checked={prepOpts.denoise}
                        onCheckedChange={(checked) =>
                          setPrepOpts((p) => ({ ...p, denoise: checked }))
                        }
                      />
                    </div>

                    <div className="flex items-center justify-between rounded-lg border px-3 py-2">
                      <div>
                        <p className="text-xs font-medium">
                          {isVi ? 'Xóa lưới vở ô ly (Remove Gridlines)' : 'Remove Gridlines'}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {isVi
                            ? 'Làm mờ dòng kẻ xanh/xám nhạt trước khi tách nét'
                            : 'Suppress pale notebook grid lines'}
                        </p>
                      </div>
                      <Switch
                        checked={prepOpts.removeGrid}
                        onCheckedChange={(checked) =>
                          setPrepOpts((p) => ({ ...p, removeGrid: checked }))
                        }
                      />
                    </div>

                    <div className="flex items-center justify-between rounded-lg border px-3 py-2">
                      <div>
                        <p className="text-xs font-medium">
                          {isVi ? 'Đảo ngược màu (Nền tối / Bảng đen)' : 'Invert (Dark Background)'}
                        </p>
                      </div>
                      <Switch
                        checked={prepOpts.invert}
                        onCheckedChange={(checked) =>
                          setPrepOpts((p) => ({ ...p, invert: checked }))
                        }
                      />
                    </div>
                  </div>
                </TabsContent>

                <TabsContent value="ai" className="mt-3 space-y-3">
                  <p className="text-xs text-muted-foreground">
                    {t.vision.modeAiDesc}
                  </p>

                  <div className="space-y-2 rounded-lg border bg-muted/25 p-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">
                        {t.settings.visionProvider}:
                      </span>
                      <Badge variant={aiConfigured ? 'default' : 'secondary'}>
                        {visionConfig.mode === 'openrouter'
                          ? t.settings.providerOpenRouter
                          : visionConfig.mode}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">
                        {t.settings.visionModel}:
                      </span>
                      <span className="truncate font-mono">{visionConfig.model || '—'}</span>
                    </div>
                    {visionConfig.apiKey.trim() && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-muted-foreground">API Key:</span>
                        <span className="font-mono text-emerald-600 dark:text-emerald-400">
                          {maskApiKey(visionConfig.apiKey)}
                        </span>
                      </div>
                    )}
                    <div className="pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => setShowQuickKeyForm((v) => !v)}
                        className="w-full justify-center gap-1.5"
                      >
                        <Settings className="size-3.5" />
                        <span>
                          {isVi
                            ? showQuickKeyForm
                              ? 'Ẩn cấu hình API Key nhanh'
                              : 'Cấu hình / Đổi API Key nhanh'
                            : showQuickKeyForm
                              ? 'Hide Quick API Key Setup'
                              : 'Quick Configure / Change API Key'}
                        </span>
                      </Button>
                    </div>
                  </div>

                  {showQuickKeyForm && (
                    <div className="space-y-2.5 rounded-lg border bg-background p-3 text-xs">
                      <div className="grid gap-1">
                        <Label className="text-[11px]">{t.settings.visionProvider}</Label>
                        <select
                          aria-label={t.settings.visionProvider}
                          value={quickDraft.mode}
                          onChange={(e) => {
                            const mode = e.target.value as VisionProviderMode;
                            setQuickDraft((prev) => ({
                              ...prev,
                              mode,
                              model: DEFAULT_MODEL_BY_MODE[mode],
                              baseUrl: DEFAULT_BASE_URL_BY_MODE[mode] ?? '',
                            }));
                          }}
                          className="h-8 rounded-md border bg-background px-2 text-xs"
                        >
                          <option value="openrouter">{t.settings.providerOpenRouter}</option>
                          <option value="openai">{t.settings.providerOpenAI}</option>
                          <option value="gemini">{t.settings.providerGemini}</option>
                          <option value="ollama">Ollama (Local Vision)</option>
                          <option value="server-proxy">Server Proxy</option>
                        </select>
                      </div>

                      {(quickDraft.mode === 'openrouter' ||
                        quickDraft.mode === 'openai' ||
                        quickDraft.mode === 'gemini') && (
                        <div className="grid gap-1">
                          <Label className="text-[11px]">API Key</Label>
                          <Input
                            type="password"
                            autoComplete="off"
                            className="h-8 text-xs"
                            placeholder={
                              quickDraft.mode === 'openrouter'
                                ? 'sk-or-v1-...'
                                : quickDraft.mode === 'gemini'
                                  ? 'AIza...'
                                  : 'sk-...'
                            }
                            value={quickDraft.apiKey}
                            onChange={(e) =>
                              setQuickDraft((prev) => ({ ...prev, apiKey: e.target.value }))
                            }
                          />
                        </div>
                      )}

                      {(quickDraft.mode === 'openrouter' ||
                        quickDraft.mode === 'openai' ||
                        quickDraft.mode === 'ollama') && (
                        <div className="grid gap-1">
                          <Label className="text-[11px]">Base URL</Label>
                          <Input
                            type="url"
                            className="h-8 text-xs"
                            placeholder={DEFAULT_BASE_URL_BY_MODE[quickDraft.mode] ?? ''}
                            value={quickDraft.baseUrl}
                            onChange={(e) =>
                              setQuickDraft((prev) => ({ ...prev, baseUrl: e.target.value }))
                            }
                          />
                        </div>
                      )}

                      <div className="grid gap-1">
                        <Label className="text-[11px]">{t.settings.visionModel}</Label>
                        <Input
                          className="h-8 text-xs"
                          placeholder={DEFAULT_MODEL_BY_MODE[quickDraft.mode]}
                          value={quickDraft.model}
                          onChange={(e) =>
                            setQuickDraft((prev) => ({ ...prev, model: e.target.value }))
                          }
                        />
                      </div>

                      <div className="flex justify-end gap-1.5">
                        <Button
                          type="button"
                          size="xs"
                          onClick={() => {
                            setVisionConfig({
                              ...quickDraft,
                              apiKey: quickDraft.apiKey.trim(),
                              baseUrl: quickDraft.baseUrl.trim(),
                              model:
                                quickDraft.model.trim() ||
                                DEFAULT_MODEL_BY_MODE[quickDraft.mode],
                            });
                            setShowQuickKeyForm(false);
                            toast.success(t.settings.saved);
                          }}
                        >
                          {t.settings.save}
                        </Button>
                      </div>
                    </div>
                  )}

                  {!aiConfigured && !showQuickKeyForm && (
                    <Alert>
                      <AlertTriangle className="size-4 text-amber-500" />
                      <AlertTitle className="text-xs">
                        {isVi ? 'Chưa cấu hình AI Vision' : 'AI Vision Not Configured'}
                      </AlertTitle>
                      <AlertDescription className="text-xs">
                        <p>{t.vision.aiRequiresKey}</p>
                        {onOpenSettings && (
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={onOpenSettings}
                            className="mt-2 gap-1.5"
                          >
                            <Settings className="size-3.5" />
                            <span>{t.app.settings}</span>
                          </Button>
                        )}
                      </AlertDescription>
                    </Alert>
                  )}
                </TabsContent>
              </Tabs>

              <div className="space-y-3 border-t pt-3">
                {isRecognizing && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span className="flex items-center gap-1.5">
                        <Loader2 className="size-3.5 animate-spin text-primary" />
                        {progressLabel || t.vision.detecting}
                      </span>
                      <span className="font-mono">{progressValue}%</span>
                    </div>
                    <Progress value={progressValue} />
                  </div>
                )}

                {recognizeError && (
                  <Alert variant="destructive">
                    <AlertTriangle className="size-4" />
                    <AlertDescription className="text-xs">
                      {recognizeError}
                    </AlertDescription>
                  </Alert>
                )}

                <div className="flex items-center justify-between gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setStep(1)}
                    disabled={isRecognizing}
                  >
                    ← {isVi ? 'Quay lại' : 'Back'}
                  </Button>
                  <Button
                    type="button"
                    onClick={() => void runRecognition()}
                    disabled={isRecognizing || (engineTab === 'ai' && !aiConfigured)}
                    className="gap-2"
                  >
                    {isRecognizing ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Wand2 className="size-4" />
                    )}
                    <span>
                      {isRecognizing
                        ? t.vision.detecting
                        : isVi
                          ? 'Chạy nhận diện đồ thị'
                          : 'Run Graph Recognition'}
                    </span>
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* STEP 3: INTERACTIVE TRACE & VERIFY OVERLAY */}
        {step === 3 && imageDataUrl && (
          <div className="grid min-h-0 flex-1 gap-3 overflow-hidden lg:grid-cols-5">
            {/* Left 3 cols: Trace & Verify Interactive Overlay */}
            <div className="flex min-h-0 flex-col gap-2 lg:col-span-3">
              {/* Overlay Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 p-1.5">
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      {
                        id: 'select',
                        icon: <MousePointer2 className="size-3.5" />,
                        label: isVi ? 'Kéo / Sửa' : 'Move / Edit',
                      },
                      {
                        id: 'add-edge',
                        icon: <Plus className="size-3.5" />,
                        label: isVi ? 'Nối 2 đỉnh' : 'Add Edge',
                      },
                      {
                        id: 'add-node',
                        icon: <CirclePlus className="size-3.5" />,
                        label: isVi ? 'Thêm đỉnh' : 'Add Node',
                      },
                      {
                        id: 'delete',
                        icon: <Trash2 className="size-3.5" />,
                        label: isVi ? 'Xóa' : 'Delete',
                      },
                    ] as const
                  ).map((tool) => (
                    <Button
                      key={tool.id}
                      type="button"
                      size="xs"
                      variant={overlayTool === tool.id ? 'default' : 'ghost'}
                      onClick={() => {
                        setOverlayTool(tool.id);
                        setPendingEdgeFrom(null);
                      }}
                      className="gap-1"
                    >
                      {tool.icon}
                      <span>{tool.label}</span>
                    </Button>
                  ))}
                </div>

                <div className="flex items-center gap-3 px-1">
                  <div className="flex items-center gap-1.5 text-xs">
                    <Switch
                      checked={draftDirected}
                      onCheckedChange={setDraftDirected}
                      size="sm"
                    />
                    <span>
                      {draftDirected ? t.canvas.directed : t.canvas.undirected}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-muted-foreground">
                      {isVi ? 'Ảnh:' : 'Img:'}
                    </span>
                    <div className="w-20">
                      <Slider
                        min={0}
                        max={100}
                        step={5}
                        value={[overlayImageOpacity]}
                        onValueChange={([v]) => setOverlayImageOpacity(v ?? 55)}
                      />
                    </div>
                    <span className="w-8 font-mono text-[11px]">
                      {overlayImageOpacity}%
                    </span>
                  </div>
                </div>
              </div>

              {/* Interactive Mini-SVG Overlay over Original Image */}
              <div className="relative flex min-h-[300px] flex-1 items-center justify-center overflow-hidden rounded-xl border bg-muted/20 p-2">
                <div
                  className="relative max-h-full max-w-full"
                  style={{ aspectRatio: `${imageSize.w} / ${imageSize.h}` }}
                >
                  <svg
                    ref={overlaySvgRef}
                    viewBox={`0 0 ${imageSize.w} ${imageSize.h}`}
                    className={cn(
                      'h-full w-full rounded-lg border bg-white shadow-xs select-none touch-none',
                      overlayTool === 'add-node' ? 'cursor-crosshair' : '',
                    )}
                    onPointerDown={(e) => {
                      if (e.button !== 0) return;
                      if (overlayTool === 'add-node') {
                        const pt = toOverlayCoords(e.clientX, e.clientY);
                        addDraftNode(pt.x, pt.y);
                      } else if (overlayTool === 'select') {
                        setSelectedNodeId(null);
                        setSelectedEdgeId(null);
                        setInlineWeightEdit(null);
                      }
                    }}
                    onPointerMove={(e) => {
                      if (!dragOverlayNodeRef.current) return;
                      const pt = toOverlayCoords(e.clientX, e.clientY);
                      const drag = dragOverlayNodeRef.current;
                      setDraftNodes((prev) =>
                        prev.map((n) =>
                          n.id === drag.id
                            ? { ...n, x: pt.x - drag.offsetX, y: pt.y - drag.offsetY }
                            : n,
                        ),
                      );
                    }}
                    onPointerUp={(e) => {
                      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                      }
                      dragOverlayNodeRef.current = null;
                    }}
                  >
                    <defs>
                      <marker
                        id="vision-arrow"
                        viewBox="0 0 10 10"
                        refX="9"
                        refY="5"
                        markerWidth="9"
                        markerHeight="9"
                        markerUnits="userSpaceOnUse"
                        orient="auto"
                      >
                        <path d="M 0 1.2 L 10 5 L 0 8.8 L 2.2 5 z" fill="#2563eb" />
                      </marker>
                      <marker
                        id="vision-arrow-warn"
                        viewBox="0 0 10 10"
                        refX="9"
                        refY="5"
                        markerWidth="9"
                        markerHeight="9"
                        markerUnits="userSpaceOnUse"
                        orient="auto"
                      >
                        <path d="M 0 1.2 L 10 5 L 0 8.8 L 2.2 5 z" fill="#f59e0b" />
                      </marker>
                    </defs>

                    {/* Background Uploaded Image */}
                    <image
                      href={imageDataUrl}
                      x={0}
                      y={0}
                      width={imageSize.w}
                      height={imageSize.h}
                      opacity={overlayImageOpacity / 100}
                      preserveAspectRatio="none"
                      pointerEvents="none"
                    />

                    {/* Detected Edges */}
                    {draftEdges.map((edge) => {
                      const geom = overlayGeometries.get(edge.id);
                      if (!geom) return null;
                      const isLowConf = edge.confidence < 0.7;
                      const isSelected = selectedEdgeId === edge.id;
                      const stroke = isSelected
                        ? '#1d4ed8'
                        : isLowConf
                          ? '#f59e0b'
                          : '#2563eb';
                      const labelStr = formatWeight(edge.weight);
                      const pillW = Math.max(24, labelStr.length * 7.5 + 12);

                      return (
                        <g
                          key={edge.id}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            if (overlayTool === 'delete') {
                              deleteDraftEdge(edge.id);
                              return;
                            }
                            setSelectedEdgeId(edge.id);
                            setSelectedNodeId(null);
                          }}
                          className="cursor-pointer"
                        >
                          <path
                            d={geom.pathD}
                            fill="none"
                            stroke="transparent"
                            strokeWidth={14}
                          />
                          <path
                            d={geom.pathD}
                            fill="none"
                            stroke={stroke}
                            strokeWidth={isSelected ? 3.2 : 2.4}
                            markerEnd={
                              draftDirected
                                ? isLowConf
                                  ? 'url(#vision-arrow-warn)'
                                  : 'url(#vision-arrow)'
                                : undefined
                            }
                          />

                          {/* Clickable Edge Weight Pill */}
                          <g
                            transform={`translate(${geom.labelX.toFixed(1)}, ${geom.labelY.toFixed(1)})`}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (overlayTool === 'delete') {
                                deleteDraftEdge(edge.id);
                                return;
                              }
                              setSelectedEdgeId(edge.id);
                              setInlineWeightEdit({
                                edgeId: edge.id,
                                x: geom.labelX,
                                y: geom.labelY,
                                value: String(edge.weight),
                              });
                            }}
                          >
                            <rect
                              x={-pillW / 2}
                              y={-10}
                              width={pillW}
                              height={20}
                              rx={9}
                              fill={isLowConf ? '#fffbeb' : '#ffffff'}
                              stroke={stroke}
                              strokeWidth={1.5}
                            />
                            <text
                              x={0}
                              y={3.5}
                              textAnchor="middle"
                              fontSize={11}
                              fontWeight={700}
                              fontFamily="ui-monospace, monospace"
                              fill="#0f172a"
                            >
                              {labelStr}
                            </text>
                            {isLowConf && (
                              <circle
                                cx={pillW / 2 - 1}
                                cy={-9}
                                r={5}
                                fill="#f59e0b"
                              />
                            )}
                          </g>
                        </g>
                      );
                    })}

                    {/* Detected Nodes */}
                    {draftNodes.map((node) => {
                      const isLowConf = node.confidence < 0.7;
                      const isSelected = selectedNodeId === node.id;
                      const isPending = pendingEdgeFrom === node.id;
                      const r = 20;

                      return (
                        <g
                          key={node.id}
                          transform={`translate(${node.x}, ${node.y})`}
                          className={
                            overlayTool === 'select' ? 'cursor-grab' : 'cursor-pointer'
                          }
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            if (overlayTool === 'delete') {
                              deleteDraftNode(node.id);
                              return;
                            }
                            if (overlayTool === 'add-edge') {
                              if (!pendingEdgeFrom) {
                                setPendingEdgeFrom(node.id);
                              } else if (pendingEdgeFrom === node.id) {
                                setPendingEdgeFrom(null);
                              } else {
                                addDraftEdge(pendingEdgeFrom, node.id);
                                setPendingEdgeFrom(null);
                              }
                              return;
                            }
                            if (overlayTool === 'select') {
                              setSelectedNodeId(node.id);
                              setSelectedEdgeId(null);
                              const pt = toOverlayCoords(e.clientX, e.clientY);
                              dragOverlayNodeRef.current = {
                                id: node.id,
                                offsetX: pt.x - node.x,
                                offsetY: pt.y - node.y,
                              };
                              overlaySvgRef.current?.setPointerCapture(e.pointerId);
                            }
                          }}
                        >
                          {(isSelected || isPending) && (
                            <circle
                              r={r + 5}
                              fill="none"
                              stroke="#2563eb"
                              strokeWidth={2}
                              strokeDasharray={isPending ? '4 3' : undefined}
                            />
                          )}
                          <circle
                            r={r}
                            fill={
                              isLowConf
                                ? 'rgba(254, 243, 199, 0.88)'
                                : 'rgba(255, 255, 255, 0.88)'
                            }
                            stroke={isLowConf ? '#f59e0b' : '#2563eb'}
                            strokeWidth={2.4}
                          />
                          <text
                            x={0}
                            y={4.5}
                            textAnchor="middle"
                            fontSize={12.5}
                            fontWeight={700}
                            fill="#0f172a"
                            pointerEvents="none"
                          >
                            {node.label}
                          </text>
                          {isLowConf && (
                            <g transform={`translate(${r - 2}, ${-r + 2})`}>
                              <circle r={7} fill="#f59e0b" stroke="#ffffff" strokeWidth={1.2} />
                              <text
                                x={0}
                                y={3}
                                textAnchor="middle"
                                fontSize={9}
                                fontWeight={800}
                                fill="#ffffff"
                              >
                                !
                              </text>
                            </g>
                          )}
                        </g>
                      );
                    })}
                  </svg>

                  {/* Inline Edge Weight Input inside Overlay */}
                  {inlineWeightEdit && (
                    <div
                      className="absolute z-20 flex items-center gap-1 rounded-md border bg-popover p-1 shadow-md"
                      style={{
                        left: `${(inlineWeightEdit.x / imageSize.w) * 100}%`,
                        top: `${(inlineWeightEdit.y / imageSize.h) * 100}%`,
                        transform: 'translate(-50%, -50%)',
                      }}
                    >
                      <Input
                        autoFocus
                        value={inlineWeightEdit.value}
                        onChange={(e) =>
                          setInlineWeightEdit((prev) =>
                            prev ? { ...prev, value: e.target.value } : null,
                          )
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            updateDraftEdgeWeight(
                              inlineWeightEdit.edgeId,
                              inlineWeightEdit.value,
                            );
                            setInlineWeightEdit(null);
                          } else if (e.key === 'Escape') {
                            setInlineWeightEdit(null);
                          }
                        }}
                        className="h-6 w-14 px-1.5 font-mono text-xs"
                      />
                      <Button
                        type="button"
                        size="icon-xs"
                        onClick={() => {
                          updateDraftEdgeWeight(
                            inlineWeightEdit.edgeId,
                            inlineWeightEdit.value,
                          );
                          setInlineWeightEdit(null);
                        }}
                      >
                        <Check className="size-3" />
                      </Button>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>
                  {overlayTool === 'add-edge'
                    ? pendingEdgeFrom
                      ? isVi
                        ? `Đang nối từ ${nodeLabelMap.get(pendingEdgeFrom) ?? pendingEdgeFrom} — nhấp đỉnh đích`
                        : `From ${nodeLabelMap.get(pendingEdgeFrom) ?? pendingEdgeFrom} — click target node`
                      : isVi
                        ? 'Nhấp 2 đỉnh liên tiếp để thêm cung bị sót'
                        : 'Click two vertices sequentially to add a missed edge'
                    : isVi
                      ? 'Mẹo: Kéo tâm đỉnh để khớp ảnh, nhấp số trọng số trên cung để sửa nhanh.'
                      : 'Tip: Drag vertex centers to align, click an edge pill to edit weight.'}
                </span>
                {selectedEdgeId && (
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => flipDraftEdge(selectedEdgeId)}
                      className="gap-1"
                    >
                      <ArrowLeftRight className="size-3" />
                      <span>{isVi ? 'Đảo chiều' : 'Flip'}</span>
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="destructive"
                      onClick={() => deleteDraftEdge(selectedEdgeId)}
                      className="gap-1"
                    >
                      <Trash2 className="size-3" />
                      <span>{isVi ? 'Xóa cung' : 'Delete'}</span>
                    </Button>
                  </div>
                )}
              </div>
            </div>

            {/* Right 2 cols: Editable Node/Edge List & Import Controls */}
            <div className="flex min-h-0 flex-col justify-between gap-3 rounded-xl border bg-card p-3 lg:col-span-2">
              <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Badge variant="secondary">
                      {draftNodes.length} {t.canvas.nodes}
                    </Badge>
                    <Badge variant="secondary">
                      {draftEdges.length} {t.canvas.edges}
                    </Badge>
                    {engineUsed && (
                      <Badge variant="outline" className="font-mono text-[10px]">
                        {engineUsed}
                      </Badge>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => setStep(2)}
                    className="gap-1"
                  >
                    <RotateCcw className="size-3" />
                    <span>{t.vision.reRunDetection}</span>
                  </Button>
                </div>

                {(lowConfidenceCount > 0 || draftWarnings.length > 0) && (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-[11px] text-amber-700 dark:text-amber-300">
                    <div className="flex items-center gap-1.5 font-medium">
                      <AlertTriangle className="size-3.5 shrink-0" />
                      <span>
                        {lowConfidenceCount > 0
                          ? t.vision.lowConfidenceWarning
                          : draftWarnings[0]}
                      </span>
                    </div>
                  </div>
                )}

                <ScrollArea className="min-h-0 flex-1 pr-2">
                  <div className="space-y-3">
                    {/* Vertices List */}
                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold text-muted-foreground">
                        {t.vision.detectedNodes}
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        {draftNodes.map((node) => (
                          <div
                            key={node.id}
                            className={cn(
                              'flex items-center gap-1 rounded-md border px-2 py-1',
                              selectedNodeId === node.id && 'border-primary bg-primary/5',
                              node.confidence < 0.7 && 'border-amber-500/60 bg-amber-500/5',
                            )}
                          >
                            <Input
                              value={node.label}
                              onChange={(e) => {
                                const val = e.target.value;
                                setDraftNodes((prev) =>
                                  prev.map((n) =>
                                    n.id === node.id
                                      ? { ...n, label: val, confidence: 1 }
                                      : n,
                                  ),
                                );
                              }}
                              className="h-6 border-0 bg-transparent px-1 font-semibold text-xs shadow-none focus-visible:ring-0"
                            />
                            {node.confidence < 0.7 && (
                              <Badge
                                variant="outline"
                                className="border-amber-500 px-1 text-[10px] text-amber-600 dark:text-amber-400"
                              >
                                {Math.round(node.confidence * 100)}%
                              </Badge>
                            )}
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-xs"
                              onClick={() => deleteDraftNode(node.id)}
                              aria-label="Delete vertex"
                            >
                              <X className="size-3 text-muted-foreground hover:text-destructive" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Edges List */}
                    <div className="space-y-1.5">
                      <p className="text-xs font-semibold text-muted-foreground">
                        {t.vision.detectedEdges}
                      </p>
                      <div className="space-y-1.5">
                        {draftEdges.map((edge) => {
                          const fromLbl = nodeLabelMap.get(edge.from) ?? edge.from;
                          const toLbl = nodeLabelMap.get(edge.to) ?? edge.to;
                          return (
                            <div
                              key={edge.id}
                              onClick={() => setSelectedEdgeId(edge.id)}
                              className={cn(
                                'flex items-center justify-between gap-1.5 rounded-md border px-2 py-1 text-xs',
                                selectedEdgeId === edge.id && 'border-primary bg-primary/5',
                                edge.confidence < 0.7 && 'border-amber-500/60 bg-amber-500/5',
                              )}
                            >
                              <span className="truncate font-medium">
                                {fromLbl} {draftDirected ? '→' : '—'} {toLbl}
                              </span>
                              <div className="flex items-center gap-1">
                                {edge.confidence < 0.7 && (
                                  <Badge
                                    variant="outline"
                                    className="border-amber-500 px-1 text-[10px] text-amber-600 dark:text-amber-400"
                                  >
                                    {Math.round(edge.confidence * 100)}%
                                  </Badge>
                                )}
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-xs"
                                  title={isVi ? 'Đảo chiều cung' : 'Flip direction'}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    flipDraftEdge(edge.id);
                                  }}
                                >
                                  <ArrowLeftRight className="size-3" />
                                </Button>
                                <Input
                                  type="number"
                                  value={edge.weight}
                                  onChange={(e) =>
                                    updateDraftEdgeWeight(edge.id, e.target.value)
                                  }
                                  className="h-6 w-14 px-1.5 font-mono text-xs"
                                />
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-xs"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    deleteDraftEdge(edge.id);
                                  }}
                                >
                                  <Trash2 className="size-3 text-muted-foreground hover:text-destructive" />
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </ScrollArea>
              </div>

              {/* Keep Trace Background Toggle + Primary Apply CTA */}
              <div className="space-y-3 border-t pt-3">
                <label className="flex cursor-pointer items-center justify-between gap-2 text-xs">
                  <span className="font-medium">
                    {isVi
                      ? 'Giữ ảnh gốc làm nền mờ trên bản vẽ chính'
                      : 'Keep original image as trace background'}
                  </span>
                  <Switch
                    checked={keepTraceBackground}
                    onCheckedChange={setKeepTraceBackground}
                  />
                </label>

                <div className="flex items-center justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => onOpenChange(false)}
                  >
                    {t.vision.cancel}
                  </Button>
                  <Button
                    type="button"
                    onClick={handleImportToMainCanvas}
                    className="flex-1 gap-1.5"
                  >
                    <Check className="size-4" />
                    <span>
                      {isVi ? 'Áp dụng vào bản vẽ chính' : t.vision.importToCanvas}
                    </span>
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
