import { useEffect } from "react"
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  SkipBack,
  SkipForward,
} from "lucide-react"
import { formatStepCounter, useI18n } from "@/i18n/useI18n"
import { useGraphStore } from "@/store/useGraphStore"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Slider } from "@/components/ui/slider"

const SPEED_OPTIONS = [
  { label: "0.5x", ms: 1400 },
  { label: "1x", ms: 700 },
  { label: "2x", ms: 350 },
  { label: "4x", ms: 175 },
] as const

export function PlaybackBar() {
  const { t, language } = useI18n()

  const runOutput = useGraphStore((s) => s.runOutput)
  const currentStepIndex = useGraphStore((s) => s.currentStepIndex)
  const isPlaying = useGraphStore((s) => s.isPlaying)
  const speedMs = useGraphStore((s) => s.speedMs)

  const setStepIndex = useGraphStore((s) => s.setStepIndex)
  const setPlaying = useGraphStore((s) => s.setPlaying)
  const setSpeedMs = useGraphStore((s) => s.setSpeedMs)

  const steps = runOutput?.steps ?? []
  const totalSteps = steps.length

  useEffect(() => {
    if (!isPlaying || totalSteps === 0) return

    const timer = window.setInterval(() => {
      const state = useGraphStore.getState()
      const maxIdx = (state.runOutput?.steps.length ?? 0) - 1
      if (state.currentStepIndex >= maxIdx) {
        state.setPlaying(false)
      } else {
        state.setStepIndex(state.currentStepIndex + 1)
      }
    }, speedMs)

    return () => window.clearInterval(timer)
  }, [isPlaying, speedMs, totalSteps])

  if (totalSteps === 0) {
    return null
  }

  const safeIndex = Math.max(0, Math.min(totalSteps - 1, currentStepIndex))
  const currentStep = steps[safeIndex]
  const stepTitle =
    language === "vi" ? currentStep.titleVi : currentStep.titleEn
  const stepExplanation =
    language === "vi" ? currentStep.explanationVi : currentStep.explanationEn

  function handleTogglePlay() {
    if (isPlaying) {
      setPlaying(false)
      return
    }
    if (safeIndex >= totalSteps - 1) {
      setStepIndex(0)
    }
    setPlaying(true)
  }

  const currentSpeedValue =
    SPEED_OPTIONS.find((opt) => opt.ms === speedMs)?.ms ?? 700

  return (
    <div className="pointer-events-none absolute inset-x-3 bottom-12 z-20 flex flex-col items-center gap-2">
      {/* Concise current-step explanation pill */}
      <div className="pointer-events-auto flex max-w-2xl items-center gap-2 rounded-full border bg-background/85 px-3.5 py-1.5 text-xs shadow-md backdrop-blur-md">
        <Badge variant="secondary" className="shrink-0 font-mono text-[10px]">
          {stepTitle}
        </Badge>
        <span className="truncate font-medium text-foreground">
          {stepExplanation}
        </span>
      </div>

      {/* Main playback controls */}
      <div className="pointer-events-auto flex w-full max-w-2xl flex-wrap items-center gap-2 rounded-xl border bg-background/90 px-3 py-2 shadow-lg backdrop-blur-md">
        <div className="flex items-center gap-0.5">
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            disabled={safeIndex <= 0}
            onClick={() => {
              setPlaying(false)
              setStepIndex(0)
            }}
            title={t.playback.firstStep}
            aria-label={t.playback.firstStep}
          >
            <SkipBack className="size-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            disabled={safeIndex <= 0}
            onClick={() => {
              setPlaying(false)
              setStepIndex(safeIndex - 1)
            }}
            title={t.playback.stepBack}
            aria-label={t.playback.stepBack}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <Button
            type="button"
            variant="default"
            size="icon-sm"
            onClick={handleTogglePlay}
            title={isPlaying ? t.playback.pause : t.playback.play}
            aria-label={isPlaying ? t.playback.pause : t.playback.play}
            className="mx-0.5"
          >
            {isPlaying ? (
              <Pause className="size-4" />
            ) : (
              <Play className="size-4 fill-current" />
            )}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            disabled={safeIndex >= totalSteps - 1}
            onClick={() => {
              setPlaying(false)
              setStepIndex(safeIndex + 1)
            }}
            title={t.playback.stepForward}
            aria-label={t.playback.stepForward}
          >
            <ChevronRight className="size-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            disabled={safeIndex >= totalSteps - 1}
            onClick={() => {
              setPlaying(false)
              setStepIndex(totalSteps - 1)
            }}
            title={t.playback.lastStep}
            aria-label={t.playback.lastStep}
          >
            <SkipForward className="size-3.5" />
          </Button>
        </div>

        {/* Timeline Slider */}
        <div className="min-w-28 flex-1 px-1">
          <Slider
            min={0}
            max={Math.max(0, totalSteps - 1)}
            step={1}
            value={[safeIndex]}
            onValueChange={([val]) => {
              if (typeof val === "number") {
                setPlaying(false)
                setStepIndex(val)
              }
            }}
            aria-label={t.playback.stepCounter}
          />
        </div>

        {/* Step Counter & Speed Selector */}
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-medium whitespace-nowrap text-muted-foreground tabular-nums">
            {formatStepCounter(
              t.playback.stepCounter,
              safeIndex + 1,
              totalSteps
            )}
          </span>

          <Select
            value={String(currentSpeedValue)}
            onValueChange={(v) => setSpeedMs(Number(v))}
          >
            <SelectTrigger
              size="sm"
              className="h-7 w-[68px] px-2 font-mono text-xs"
              aria-label={t.playback.speed}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              {SPEED_OPTIONS.map((opt) => (
                <SelectItem
                  key={opt.ms}
                  value={String(opt.ms)}
                  className="font-mono text-xs"
                >
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  )
}
