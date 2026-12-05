import {
  Eye,
  EyeOff,
  Grid3X3,
  Image as ImageIcon,
  Maximize2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useI18n } from '@/i18n/useI18n';
import { cn } from '@/lib/utils';
import { useGraphStore } from '@/store/useGraphStore';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Separator } from '@/components/ui/separator';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';

export interface CanvasHudProps {
  className?: string;
}

const MIN_ZOOM = 0.35;
const MAX_ZOOM = 2.5;

function clampZoom(z: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(z.toFixed(2))));
}

export function CanvasHud({ className }: CanvasHudProps) {
  const { t, language } = useI18n();
  const isVi = language === 'vi';

  const nodes = useGraphStore((s) => s.nodes);
  const zoom = useGraphStore((s) => s.zoom);
  const pan = useGraphStore((s) => s.pan);
  const snapToGrid = useGraphStore((s) => s.snapToGrid);
  const traceImageUrl = useGraphStore((s) => s.traceImageUrl);
  const traceOpacity = useGraphStore((s) => s.traceOpacity);
  const showTraceImage = useGraphStore((s) => s.showTraceImage);

  const setZoom = useGraphStore((s) => s.setZoom);
  const setPan = useGraphStore((s) => s.setPan);
  const setSnapToGrid = useGraphStore((s) => s.setSnapToGrid);
  const setTraceOpacity = useGraphStore((s) => s.setTraceOpacity);
  const setShowTraceImage = useGraphStore((s) => s.setShowTraceImage);

  function getSvgBox(): { width: number; height: number } {
    const svg = document.getElementById('ktrqd-graph-svg');
    if (svg) {
      const rect = svg.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        return { width: rect.width, height: rect.height };
      }
    }
    return { width: 900, height: 600 };
  }

  function handleZoomAroundCenter(nextRaw: number) {
    const nextZoom = clampZoom(nextRaw);
    if (Math.abs(nextZoom - zoom) < 1e-4) return;
    const { width, height } = getSvgBox();
    const cx = width / 2;
    const cy = height / 2;
    const wx = (cx - pan.x) / zoom;
    const wy = (cy - pan.y) / zoom;
    setZoom(nextZoom);
    setPan({
      x: cx - wx * nextZoom,
      y: cy - wy * nextZoom,
    });
  }

  function handleFitView() {
    const { width, height } = getSvgBox();
    if (nodes.length === 0) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
      return;
    }

    const xs = nodes.map((n) => n.x);
    const ys = nodes.map((n) => n.y);
    const pad = 84;
    const minX = Math.min(...xs) - pad;
    const maxX = Math.max(...xs) + pad;
    const minY = Math.min(...ys) - pad;
    const maxY = Math.max(...ys) + pad;

    const boxW = Math.max(120, maxX - minX);
    const boxH = Math.max(120, maxY - minY);
    const nextZoom = clampZoom(Math.min(width / boxW, height / boxH, 1.35));

    const worldCenterX = (minX + maxX) / 2;
    const worldCenterY = (minY + maxY) / 2;
    setZoom(nextZoom);
    setPan({
      x: width / 2 - worldCenterX * nextZoom,
      y: height / 2 - worldCenterY * nextZoom,
    });
  }

  return (
    <TooltipProvider delayDuration={200}>
      {/* Top-Right Floating Controls HUD */}
      <div
        className={cn(
          'pointer-events-auto absolute top-3 right-3 z-20 flex items-center gap-1 rounded-xl border bg-background/90 p-1 shadow-md backdrop-blur supports-[backdrop-filter]:bg-background/75',
          className,
        )}
      >
        {/* Zoom Controls */}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={zoom <= MIN_ZOOM}
              onClick={() => handleZoomAroundCenter(zoom - 0.15)}
              aria-label={t.canvas.zoomOut}
            >
              <ZoomOut className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t.canvas.zoomOut}</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => handleZoomAroundCenter(1)}
              className="min-w-12 font-mono text-xs"
            >
              {Math.round(zoom * 100)}%
            </Button>
          </TooltipTrigger>
          <TooltipContent>100%</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={zoom >= MAX_ZOOM}
              onClick={() => handleZoomAroundCenter(zoom + 0.15)}
              aria-label={t.canvas.zoomIn}
            >
              <ZoomIn className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t.canvas.zoomIn}</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={handleFitView}
              aria-label={t.canvas.fitView}
            >
              <Maximize2 className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t.canvas.fitView}</TooltipContent>
        </Tooltip>

        <Separator orientation="vertical" className="mx-0.5 h-5" />

        {/* Snap to Grid */}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant={snapToGrid ? 'secondary' : 'ghost'}
              size="icon-sm"
              onClick={() => setSnapToGrid(!snapToGrid)}
              aria-label={t.canvas.snapToGrid}
              className={snapToGrid ? 'text-primary' : ''}
            >
              <Grid3X3 className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            {t.canvas.snapToGrid} (20px)
          </TooltipContent>
        </Tooltip>

        {/* Background Trace Image Opacity Control (when traceImageUrl exists) */}
        {traceImageUrl && (
          <>
            <Separator orientation="vertical" className="mx-0.5 h-5" />
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant={showTraceImage ? 'secondary' : 'ghost'}
                  size="sm"
                  className={cn('gap-1.5 px-2 text-xs', showTraceImage && 'text-primary')}
                >
                  <ImageIcon className="size-3.5" />
                  <span className="hidden sm:inline">
                    {Math.round(traceOpacity * 100)}%
                  </span>
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-64 space-y-3 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium">
                    {isVi ? 'Ảnh nền mờ (Trace)' : 'Trace Image Overlay'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {showTraceImage ? (
                      <Eye className="size-3.5 text-muted-foreground" />
                    ) : (
                      <EyeOff className="size-3.5 text-muted-foreground" />
                    )}
                    <Switch
                      checked={showTraceImage}
                      onCheckedChange={setShowTraceImage}
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px] text-muted-foreground">
                    <span>{isVi ? 'Độ mờ' : 'Opacity'}</span>
                    <span className="font-mono">
                      {Math.round(traceOpacity * 100)}%
                    </span>
                  </div>
                  <Slider
                    min={0}
                    max={100}
                    step={5}
                    value={[Math.round(traceOpacity * 100)]}
                    onValueChange={([v]) => setTraceOpacity((v ?? 35) / 100)}
                  />
                </div>
              </PopoverContent>
            </Popover>
          </>
        )}
      </div>
    </TooltipProvider>
  );
}
