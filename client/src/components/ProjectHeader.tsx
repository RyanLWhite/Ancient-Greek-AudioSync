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
  onToggleFilter: () => void;
  onExport: () => void;
  onExportText: () => void;
  onAudioUpload?: (file: File) => void;
}

export function ProjectHeader({
  project,
  hasUnsavedChanges,
  showNeedsReviewOnly,
  isUploadingAudio,
  onToggleFilter,
  onExport,
  onExportText,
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
    <header className="h-14 bg-card border-b border-border flex items-center justify-between px-4 sticky top-0 z-20">
      <div className="flex items-center gap-3">
        <Link href="/">
          <Button
            data-testid="button-back"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>

        <div className="h-6 w-px bg-border" />

        <div>
          <h1 className="font-serif text-lg font-semibold text-foreground leading-none">
            {project.title}
          </h1>
          <div className="flex items-center gap-2 mt-0.5">
            <span className="text-[10px] text-muted-foreground flex items-center gap-1">
              <Music className="h-2.5 w-2.5" />
              {project.audioFilename}
            </span>
            {project.audioStorageKey ? (
              <span className="text-[10px] text-muted-foreground">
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
                  className="h-5 px-2 text-[10px] gap-1"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploadingAudio}
                >
                  <Upload className="h-2.5 w-2.5" />
                  {isUploadingAudio ? "Uploading..." : "Upload Audio"}
                </Button>
              </>
            )}
            {hasUnsavedChanges && (
              <span className="text-[10px] text-primary font-medium flex items-center gap-1">
                <Save className="h-2.5 w-2.5" />
                Unsaved
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Button
          data-testid="button-filter-review"
          variant={showNeedsReviewOnly ? "secondary" : "ghost"}
          size="sm"
          onClick={onToggleFilter}
          className={`gap-1.5 text-xs ${
            showNeedsReviewOnly ? "bg-destructive/10 text-destructive hover:bg-destructive/20" : ""
          }`}
        >
          <Filter className="h-3.5 w-3.5" />
          Needs Review
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              data-testid="button-export"
              variant="outline"
              size="sm"
              className="gap-1.5 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              Export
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
            <DropdownMenuSeparator />
            <DropdownMenuItem data-testid="menu-slice-audio">
              <Music className="h-4 w-4 mr-2" />
              Slice Audio Segments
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
