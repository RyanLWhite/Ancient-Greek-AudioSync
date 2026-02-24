import { useState, memo } from "react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Play,
  Pause,
  RotateCcw,
  Repeat,
  Flag,
  FlagOff,
  Gauge,
} from "lucide-react";
import { formatTime } from "@/lib/mockData";
import { TimeStore, useTimeStoreMs } from "@/lib/timeStore";

interface AudioControlsProps {
  timeStore: TimeStore;
  durationMs: number;
  isPlaying: boolean;
  playbackSpeed: number;
  isLooping: boolean;
  onPlayPause: () => void;
  onSeek: (ms: number) => void;
  onRewind: () => void;
  onSpeedChange: (speed: number) => void;
  onLoopToggle: () => void;
  onMarkStart: () => void;
  onMarkEnd: () => void;
}

const SPEED_OPTIONS = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];

export const AudioControls = memo(function AudioControls({
  timeStore,
  durationMs,
  isPlaying,
  playbackSpeed,
  isLooping,
  onPlayPause,
  onSeek,
  onRewind,
  onSpeedChange,
  onLoopToggle,
  onMarkStart,
  onMarkEnd,
}: AudioControlsProps) {
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const currentTimeMs = useTimeStoreMs(timeStore);

  const progress = durationMs > 0 ? (currentTimeMs / durationMs) * 100 : 0;

  return (
    <div className="bg-card border border-border rounded-xl p-3 md:p-5 shadow-md">
      <div className="flex items-center justify-between mb-3 md:mb-4">
        <span className="timestamp-badge text-muted-foreground">
          {formatTime(currentTimeMs)}
        </span>
        <span className="timestamp-badge text-muted-foreground">
          {formatTime(durationMs)}
        </span>
      </div>

      <div className="mb-4 md:mb-6">
        <Slider
          data-testid="slider-timeline"
          value={[progress]}
          max={100}
          step={0.1}
          onValueChange={(value) => onSeek((value[0] / 100) * durationMs)}
          className="cursor-pointer"
        />
      </div>

      <div className="flex items-center justify-center gap-2 mb-4 md:mb-5">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              data-testid="button-rewind"
              variant="ghost"
              size="icon"
              onClick={onRewind}
              className="h-9 w-9 md:h-10 md:w-10 rounded-full hover:bg-secondary"
            >
              <RotateCcw className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Rewind 2s (←)</TooltipContent>
        </Tooltip>

        <Button
          data-testid="button-play-pause"
          variant="default"
          size="icon"
          onClick={onPlayPause}
          className="h-12 w-12 md:h-14 md:w-14 rounded-full shadow-lg animate-pulse-gold"
        >
          {isPlaying ? (
            <Pause className="h-5 w-5 md:h-6 md:w-6" />
          ) : (
            <Play className="h-5 w-5 md:h-6 md:w-6 ml-0.5" />
          )}
        </Button>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              data-testid="button-loop"
              variant={isLooping ? "secondary" : "ghost"}
              size="icon"
              onClick={onLoopToggle}
              className={`h-9 w-9 md:h-10 md:w-10 rounded-full ${
                isLooping ? "bg-primary/20 text-primary" : "hover:bg-secondary"
              }`}
            >
              <Repeat className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Loop current line</TooltipContent>
        </Tooltip>
      </div>

      <div className="flex items-center justify-between gap-2">
        <div className="relative">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                data-testid="button-speed"
                variant="ghost"
                size="sm"
                onClick={() => setShowSpeedMenu(!showSpeedMenu)}
                className="gap-1 md:gap-1.5 text-xs font-mono px-2 md:px-3"
              >
                <Gauge className="h-3.5 w-3.5" />
                {playbackSpeed}x
              </Button>
            </TooltipTrigger>
            <TooltipContent>Playback speed ([ / ])</TooltipContent>
          </Tooltip>

          {showSpeedMenu && (
            <div className="absolute bottom-full left-0 mb-2 bg-popover border border-border rounded-lg shadow-lg p-1 z-10 animate-slide-in-left">
              {SPEED_OPTIONS.map((speed) => (
                <button
                  key={speed}
                  data-testid={`button-speed-${speed}`}
                  onClick={() => {
                    onSpeedChange(speed);
                    setShowSpeedMenu(false);
                  }}
                  className={`block w-full px-3 py-1.5 text-xs font-mono text-left rounded hover:bg-secondary transition-colors ${
                    playbackSpeed === speed ? "bg-primary/20 text-primary" : ""
                  }`}
                >
                  {speed}x
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex gap-1.5 md:gap-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                data-testid="button-mark-start"
                variant="outline"
                size="sm"
                onClick={onMarkStart}
                className="gap-1 md:gap-1.5 text-xs border-primary/30 hover:bg-primary/10 hover:border-primary/50 px-2 md:px-3"
              >
                <Flag className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Mark</span> Start
              </Button>
            </TooltipTrigger>
            <TooltipContent>Set start time (S)</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                data-testid="button-mark-end"
                variant="outline"
                size="sm"
                onClick={onMarkEnd}
                className="gap-1 md:gap-1.5 text-xs border-primary/30 hover:bg-primary/10 hover:border-primary/50 px-2 md:px-3"
              >
                <FlagOff className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Mark</span> End
              </Button>
            </TooltipTrigger>
            <TooltipContent>Set end time (E)</TooltipContent>
          </Tooltip>
        </div>
      </div>

      <div className="mt-3 md:mt-4 pt-3 md:pt-4 border-t border-border hidden sm:block">
        <p className="text-[10px] text-muted-foreground text-center tracking-wide uppercase">
          Hotkeys: Space = Play · ← = Rewind · → = Fast Forward · S = Start · E = End · ↑↓ = Navigate
        </p>
      </div>
    </div>
  );
});
