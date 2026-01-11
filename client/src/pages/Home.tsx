import { useState, useRef, DragEvent } from "react";
import { Link, useLocation } from "wouter";
import { mockProjects, Project, formatDuration } from "@/lib/mockData";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Plus,
  Scroll,
  Music,
  Clock,
  Calendar,
  ArrowRight,
  Upload,
  FileText,
  Check,
  X,
} from "lucide-react";

interface DroppedFile {
  name: string;
  size: number;
  type: string;
}

export default function Home() {
  const [, navigate] = useLocation();
  const [projects] = useState<Project[]>(mockProjects);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [textFile, setTextFile] = useState<DroppedFile | null>(null);
  const [audioFile, setAudioFile] = useState<DroppedFile | null>(null);
  const [textDragOver, setTextDragOver] = useState(false);
  const [audioDragOver, setAudioDragOver] = useState(false);

  const textInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const handleTextDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setTextDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file && (file.type === "text/plain" || file.name.endsWith(".txt"))) {
      setTextFile({ name: file.name, size: file.size, type: file.type });
    }
  };

  const handleAudioDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setAudioDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file && (file.type.startsWith("audio/") || /\.(mp3|m4a|wav)$/i.test(file.name))) {
      setAudioFile({ name: file.name, size: file.size, type: file.type });
    }
  };

  const handleTextInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setTextFile({ name: file.name, size: file.size, type: file.type });
    }
  };

  const handleAudioInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setAudioFile({ name: file.name, size: file.size, type: file.type });
    }
  };

  const handleCreateProject = () => {
    navigate("/project/proj-new");
    setIsCreateOpen(false);
  };

  const resetForm = () => {
    setNewProjectName("");
    setTextFile(null);
    setAudioFile(null);
  };

  return (
    <div className="min-h-screen bg-background grain">
      <header className="border-b border-border bg-card/50 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center">
              <Scroll className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h1 className="font-serif text-xl font-bold text-foreground tracking-tight">
                Logion
              </h1>
              <p className="text-[10px] text-muted-foreground tracking-widest uppercase">
                Ancient Greek Audio Timestamping
              </p>
            </div>
          </div>

          <Dialog open={isCreateOpen} onOpenChange={(open) => {
            setIsCreateOpen(open);
            if (!open) resetForm();
          }}>
            <DialogTrigger asChild>
              <Button data-testid="button-new-project" className="gap-2">
                <Plus className="h-4 w-4" />
                New Project
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle className="font-serif text-xl">
                  Create New Project
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-4 pt-4">
                <div className="space-y-2">
                  <Label htmlFor="project-name">Project Name</Label>
                  <Input
                    id="project-name"
                    data-testid="input-project-name"
                    placeholder="e.g., Iliad Book 2"
                    value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <Label>Text File</Label>
                  <input
                    ref={textInputRef}
                    type="file"
                    accept=".txt,text/plain"
                    className="hidden"
                    onChange={handleTextInputChange}
                  />
                  {textFile ? (
                    <div
                      data-testid="dropzone-text-filled"
                      className="border-2 border-primary/50 bg-primary/5 rounded-lg p-4 flex items-center gap-3"
                    >
                      <div className="h-10 w-10 rounded-lg bg-primary/20 flex items-center justify-center">
                        <FileText className="h-5 w-5 text-primary" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-foreground truncate">
                          {textFile.name}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatFileSize(textFile.size)}
                        </p>
                      </div>
                      <Button
                        data-testid="button-remove-text"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-destructive"
                        onClick={() => setTextFile(null)}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ) : (
                    <div
                      data-testid="dropzone-text"
                      onDragOver={(e) => { e.preventDefault(); setTextDragOver(true); }}
                      onDragLeave={() => setTextDragOver(false)}
                      onDrop={handleTextDrop}
                      onClick={() => textInputRef.current?.click()}
                      className={`border-2 border-dashed rounded-lg p-6 text-center transition-colors cursor-pointer ${
                        textDragOver
                          ? "border-primary bg-primary/10"
                          : "border-border hover:border-primary/50 hover:bg-primary/5"
                      }`}
                    >
                      <FileText className={`h-8 w-8 mx-auto mb-2 ${textDragOver ? "text-primary" : "text-muted-foreground"}`} />
                      <p className="text-sm text-muted-foreground">
                        {textDragOver ? "Drop to upload" : "Drop text file here or click to browse"}
                      </p>
                      <p className="text-xs text-muted-foreground/70 mt-1">
                        Plain text with ## section markers
                      </p>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <Label>Audio File</Label>
                  <input
                    ref={audioInputRef}
                    type="file"
                    accept="audio/*,.mp3,.m4a,.wav"
                    className="hidden"
                    onChange={handleAudioInputChange}
                  />
                  {audioFile ? (
                    <div
                      data-testid="dropzone-audio-filled"
                      className="border-2 border-primary/50 bg-primary/5 rounded-lg p-4 flex items-center gap-3"
                    >
                      <div className="h-10 w-10 rounded-lg bg-primary/20 flex items-center justify-center">
                        <Music className="h-5 w-5 text-primary" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-foreground truncate">
                          {audioFile.name}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatFileSize(audioFile.size)}
                        </p>
                      </div>
                      <Button
                        data-testid="button-remove-audio"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-destructive"
                        onClick={() => setAudioFile(null)}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ) : (
                    <div
                      data-testid="dropzone-audio"
                      onDragOver={(e) => { e.preventDefault(); setAudioDragOver(true); }}
                      onDragLeave={() => setAudioDragOver(false)}
                      onDrop={handleAudioDrop}
                      onClick={() => audioInputRef.current?.click()}
                      className={`border-2 border-dashed rounded-lg p-6 text-center transition-colors cursor-pointer ${
                        audioDragOver
                          ? "border-primary bg-primary/10"
                          : "border-border hover:border-primary/50 hover:bg-primary/5"
                      }`}
                    >
                      <Music className={`h-8 w-8 mx-auto mb-2 ${audioDragOver ? "text-primary" : "text-muted-foreground"}`} />
                      <p className="text-sm text-muted-foreground">
                        {audioDragOver ? "Drop to upload" : "Drop audio file here or click to browse"}
                      </p>
                      <p className="text-xs text-muted-foreground/70 mt-1">
                        MP3, M4A, or WAV (large files supported)
                      </p>
                    </div>
                  )}
                </div>

                <Button
                  data-testid="button-create-project"
                  className="w-full"
                  disabled={!newProjectName.trim() || !textFile || !audioFile}
                  onClick={handleCreateProject}
                >
                  {textFile && audioFile ? (
                    <Check className="h-4 w-4 mr-2" />
                  ) : (
                    <Upload className="h-4 w-4 mr-2" />
                  )}
                  Create Project
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-10">
        <div className="mb-8">
          <h2 className="font-serif text-2xl font-semibold text-foreground mb-2">
            Your Projects
          </h2>
          <p className="text-muted-foreground">
            Select a project to continue timestamping or create a new one.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {projects.map((project) => (
            <Link key={project.id} href={`/project/${project.id}`}>
              <Card
                data-testid={`card-project-${project.id}`}
                className="p-5 hover:shadow-lg hover:border-primary/30 transition-all duration-200 cursor-pointer group"
              >
                <div className="flex items-start justify-between mb-3">
                  <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center group-hover:bg-primary/20 transition-colors">
                    <Scroll className="h-5 w-5 text-primary" />
                  </div>
                  <ArrowRight className="h-4 w-4 text-muted-foreground opacity-0 group-hover:opacity-100 group-hover:translate-x-1 transition-all" />
                </div>

                <h3 className="font-serif text-lg font-semibold text-foreground mb-1 group-hover:text-primary transition-colors">
                  {project.title}
                </h3>

                <div className="flex items-center gap-1 text-xs text-muted-foreground mb-3">
                  <Music className="h-3 w-3" />
                  <span className="truncate">{project.audioFilename}</span>
                </div>

                <div className="flex items-center gap-4 text-xs text-muted-foreground pt-3 border-t border-border">
                  <span className="flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {formatDuration(project.audioDurationMs)}
                  </span>
                  <span className="flex items-center gap-1">
                    <Calendar className="h-3 w-3" />
                    {new Date(project.updatedAt).toLocaleDateString()}
                  </span>
                </div>
              </Card>
            </Link>
          ))}

          <Card
            data-testid="card-new-project"
            onClick={() => setIsCreateOpen(true)}
            className="p-5 border-dashed hover:border-primary/50 hover:bg-primary/5 transition-all duration-200 cursor-pointer flex flex-col items-center justify-center min-h-[180px]"
          >
            <div className="h-12 w-12 rounded-full bg-muted flex items-center justify-center mb-3">
              <Plus className="h-6 w-6 text-muted-foreground" />
            </div>
            <p className="text-sm font-medium text-muted-foreground">
              Create New Project
            </p>
          </Card>
        </div>
      </main>
    </div>
  );
}
