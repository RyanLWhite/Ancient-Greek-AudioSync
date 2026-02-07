import { useRef } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ArrowLeft,
  Download,
  Settings,
  FileText,
  Music,
  MoreHorizontal,
  Save,
  Filter,
  Upload,
} from "lucide-react";
import { Link } from "wouter";

interface Project {
  id: string;
  title: string;
  audioFilename: string;
  audioStorageKey: string | null;
  audioDurationMs: number | null;
}

const formatDuration = (ms: number | null) => {
  if (!ms) return "--:--";
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
};

interface ProjectHeaderProps {
  project: Project;
  hasUnsavedChanges: boolean;
  showNeedsReviewOnly: boolean;
  isUploadingAudio?: boolean;
  isSlicingAudio?: boolean;
  onToggleFilter: () => void;
  onExport: () => void;
  onExportText: () => void;
  onExportJson: () => void;
  onSliceAudio: () => void;
  onAudioUpload?: (file: File) => void;
}

export function ProjectHeader({
  project,
  hasUnsavedChanges,
  showNeedsReviewOnly,
  isUploadingAudio,
  isSlicingAudio,
  onToggleFilter,
  onExport,
  onExportText,
  onExportJson,
  onSliceAudio,
  onAudioUpload,
}: ProjectHeaderProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && onAudioUpload) {
      onAudioUpload(file);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  return (
    <header className="h-12 md:h-14 bg-card border-b border-border flex items-center justify-between px-2 md:px-4 sticky top-0 z-20">
      <div className="flex items-center gap-2 md:gap-3 min-w-0 flex-1">
        <Link href="/">
          <Button
            data-testid="button-back"
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>

        <div className="h-6 w-px bg-border hidden md:block" />

        <div className="min-w-0 flex-1">
          <h1 className="font-serif text-sm md:text-lg font-semibold text-foreground leading-none truncate">
            {project.title}
          </h1>
          <div className="flex items-center gap-2 mt-0.5">
            <span className="text-[10px] text-muted-foreground flex items-center gap-1 truncate">
              <Music className="h-2.5 w-2.5 shrink-0" />
              <span className="truncate hidden sm:inline">{project.audioFilename}</span>
              <span className="truncate sm:hidden">{project.audioFilename.length > 15 ? project.audioFilename.slice(0, 12) + "..." : project.audioFilename}</span>
            </span>
            {project.audioStorageKey ? (
              <span className="text-[10px] text-muted-foreground shrink-0">
                ({formatDuration(project.audioDurationMs)})
              </span>
            ) : (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="audio/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <Button
                  data-testid="button-upload-audio"
                  variant="outline"
                  size="sm"
                  className="h-5 px-2 text-[10px] gap-1 shrink-0"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploadingAudio}
                >
                  <Upload className="h-2.5 w-2.5" />
                  <span className="hidden sm:inline">{isUploadingAudio ? "Uploading..." : "Upload Audio"}</span>
                  <span className="sm:hidden">{isUploadingAudio ? "..." : "Upload"}</span>
                </Button>
              </>
            )}
            {hasUnsavedChanges && (
              <span className="text-[10px] text-primary font-medium flex items-center gap-1 shrink-0">
                <Save className="h-2.5 w-2.5" />
                <span className="hidden sm:inline">Unsaved</span>
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1 md:gap-2 shrink-0">
        <Button
          data-testid="button-filter-review"
          variant={showNeedsReviewOnly ? "secondary" : "ghost"}
          size="sm"
          onClick={onToggleFilter}
          className={`gap-1 md:gap-1.5 text-xs px-2 md:px-3 ${
            showNeedsReviewOnly ? "bg-destructive/10 text-destructive hover:bg-destructive/20" : ""
          }`}
        >
          <Filter className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Needs Review</span>
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              data-testid="button-export"
              variant="outline"
              size="sm"
              className="gap-1 md:gap-1.5 text-xs px-2 md:px-3"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Export</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem data-testid="menu-export-yaml" onClick={onExport}>
              <FileText className="h-4 w-4 mr-2" />
              Export YAML Manifest
            </DropdownMenuItem>
            <DropdownMenuItem data-testid="menu-export-text" onClick={onExportText}>
              <FileText className="h-4 w-4 mr-2" />
              Export Labeled Text
            </DropdownMenuItem>
            <DropdownMenuItem data-testid="menu-export-json" onClick={onExportJson}>
              <Download className="h-4 w-4 mr-2" />
              Export Project (.logion.json)
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem data-testid="menu-slice-audio" onClick={onSliceAudio} disabled={isSlicingAudio || !project.audioStorageKey}>
              <Music className="h-4 w-4 mr-2" />
              {isSlicingAudio ? "Slicing..." : "Slice Audio Segments"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              data-testid="button-more"
              variant="ghost"
              size="icon"
              className="h-8 w-8"
            >
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem data-testid="menu-settings">
              <Settings className="h-4 w-4 mr-2" />
              Project Settings
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
