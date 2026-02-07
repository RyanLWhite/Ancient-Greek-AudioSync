import { useState, useRef, DragEvent, useEffect } from "react";
import { Link, useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
  DialogFooter,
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
  LogOut,
  Trash2,
  Download,
} from "lucide-react";
import { toast } from "sonner";
import { isUnauthorizedError } from "@/lib/auth-utils";

interface DroppedFile {
  name: string;
  size: number;
  type: string;
  file: File;
}

interface Project {
  id: string;
  userId: string;
  title: string;
  audioFilename: string;
  audioDurationMs: number | null;
  createdAt: string;
  updatedAt: string;
}

const formatDuration = (ms: number | null) => {
  if (!ms) return "--:--";
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
};

function LandingPage() {
  return (
    <div className="min-h-screen bg-background grain flex flex-col">
      <header className="border-b border-border bg-card/50 backdrop-blur-sm">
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

          <Button asChild data-testid="button-login">
            <a href="/api/login">Sign In</a>
          </Button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6">
        <div className="max-w-4xl w-full">
          <div className="text-center mb-12">
            <div className="h-20 w-20 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-6">
              <Scroll className="h-10 w-10 text-primary" />
            </div>
            <h2 className="font-serif text-5xl font-bold text-foreground mb-4 tracking-tight">
              Precision Timestamping for Ancient Greek Audio
            </h2>
            <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
              Create precise line-by-line timestamps for Greek text and audio recordings.
              Built for scholars, narrators, and TTS training workflows.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6 mb-12">
            <Card className="p-6">
              <div className="h-12 w-12 rounded-lg bg-primary/10 flex items-center justify-center mb-4">
                <FileText className="h-6 w-6 text-primary" />
              </div>
              <h3 className="font-serif text-lg font-semibold text-foreground mb-2">
                Section Markers
              </h3>
              <p className="text-sm text-muted-foreground">
                Upload text with ## section markers for hierarchical organization
              </p>
            </Card>

            <Card className="p-6">
              <div className="h-12 w-12 rounded-lg bg-primary/10 flex items-center justify-center mb-4">
                <Clock className="h-6 w-6 text-primary" />
              </div>
              <h3 className="font-serif text-lg font-semibold text-foreground mb-2">
                Inline Editing
              </h3>
              <p className="text-sm text-muted-foreground">
                Click any timestamp to edit with flexible format parsing (m:ss.cc)
              </p>
            </Card>

            <Card className="p-6">
              <div className="h-12 w-12 rounded-lg bg-primary/10 flex items-center justify-center mb-4">
                <Upload className="h-6 w-6 text-primary" />
              </div>
              <h3 className="font-serif text-lg font-semibold text-foreground mb-2">
                YAML Export
              </h3>
              <p className="text-sm text-muted-foreground">
                Export timestamped manifests for TTS training or audio slicing
              </p>
            </Card>
          </div>

          <div className="text-center">
            <Button size="lg" asChild className="gap-2">
              <a href="/api/login">
                Get Started
                <ArrowRight className="h-4 w-4" />
              </a>
            </Button>
          </div>
        </div>
      </main>

      <footer className="border-t border-border py-6">
        <div className="max-w-6xl mx-auto px-6 text-center text-sm text-muted-foreground">
          © 2026 Logion. Built for Classical Greek scholars.
        </div>
      </footer>
    </div>
  );
}

function ProjectsPage() {
  const { user } = useAuth();
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null);
  const [newProjectName, setNewProjectName] = useState("");
  const [textFile, setTextFile] = useState<DroppedFile | null>(null);
  const [audioFile, setAudioFile] = useState<DroppedFile | null>(null);
  const [textDragOver, setTextDragOver] = useState(false);
  const [audioDragOver, setAudioDragOver] = useState(false);
  const [isImporting, setIsImporting] = useState(false);

  const textInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const { data: projects = [], isLoading, error } = useQuery<Project[]>({
    queryKey: ["projects"],
    queryFn: async () => {
      const res = await fetch("/api/projects", {
        credentials: "include",
      });
      if (!res.ok) {
        throw new Error(await res.text());
      }
      return res.json();
    },
  });

  const createProjectMutation = useMutation({
    mutationFn: async (data: { title: string; audioFilename: string; audioStorageKey?: string; textContent: string }) => {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || "Failed to create project");
      }
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      toast.success("Project created successfully!");
      setIsCreateOpen(false);
      resetForm();
      navigate(`/project/${data.project.id}`);
    },
    onError: (error: any) => {
      if (isUnauthorizedError(error)) {
        toast.error("Session expired. Redirecting to login...");
        setTimeout(() => { window.location.href = "/api/login"; }, 500);
        return;
      }
      toast.error(error.message || "Failed to create project");
    },
  });

  const deleteProjectMutation = useMutation({
    mutationFn: async (projectId: string) => {
      const res = await fetch(`/api/projects/${projectId}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || "Failed to delete project");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      toast.success("Project deleted successfully");
    },
    onError: (error: any) => {
      if (isUnauthorizedError(error)) {
        toast.error("Session expired. Redirecting to login...");
        setTimeout(() => { window.location.href = "/api/login"; }, 500);
        return;
      }
      toast.error(error.message || "Failed to delete project");
    },
  });

  useEffect(() => {
    if (error && isUnauthorizedError(error)) {
      toast.error("Session expired. Redirecting to login...");
      setTimeout(() => { window.location.href = "/api/login"; }, 500);
    }
  }, [error]);

  const handleImportProject = async (file: File) => {
    setIsImporting(true);
    try {
      const content = await file.text();
      const parsed = JSON.parse(content);

      const res = await fetch("/api/projects/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(parsed),
      });

      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || "Failed to import project");
      }

      const data = await res.json();
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      toast.success(`Project imported! ${data.sectionsCreated} sections, ${data.linesCreated} lines.`);
      navigate(`/project/${data.project.id}`);
    } catch (error: any) {
      if (isUnauthorizedError(error)) {
        toast.error("Session expired. Redirecting to login...");
        setTimeout(() => { window.location.href = "/api/login"; }, 500);
        return;
      }
      if (error instanceof SyntaxError) {
        toast.error("Invalid file format. Please select a valid .logion.json file.");
      } else {
        toast.error(error.message || "Failed to import project");
      }
    } finally {
      setIsImporting(false);
      if (importInputRef.current) {
        importInputRef.current.value = "";
      }
    }
  };

  const handleImportInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleImportProject(file);
    }
  };

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const handleTextDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setTextDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file && (file.type === "text/plain" || file.type === "text/markdown" || file.name.endsWith(".txt") || file.name.endsWith(".md"))) {
      setTextFile({ name: file.name, size: file.size, type: file.type, file });
    }
  };

  const handleAudioDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setAudioDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file && (file.type.startsWith("audio/") || /\.(mp3|m4a|wav)$/i.test(file.name))) {
      setAudioFile({ name: file.name, size: file.size, type: file.type, file });
    }
  };

  const handleTextInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setTextFile({ name: file.name, size: file.size, type: file.type, file });
    }
  };

  const handleAudioInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setAudioFile({ name: file.name, size: file.size, type: file.type, file });
    }
  };

  const handleCreateProject = async () => {
    if (!textFile || !audioFile || !newProjectName.trim()) return;

    try {
      // Step 1: Upload audio file to object storage
      const urlResponse = await fetch("/api/uploads/request-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: audioFile.name,
          size: audioFile.size,
          contentType: audioFile.type || "audio/mpeg",
        }),
      });

      if (!urlResponse.ok) {
        throw new Error("Failed to get upload URL");
      }

      const { uploadURL, objectPath } = await urlResponse.json();

      // Step 2: Upload file directly to presigned URL
      const uploadResponse = await fetch(uploadURL, {
        method: "PUT",
        body: audioFile.file,
        headers: { "Content-Type": audioFile.type || "audio/mpeg" },
      });

      if (!uploadResponse.ok) {
        throw new Error("Failed to upload audio file");
      }

      // Step 3: Read text file content
      const textContent = await textFile.file.text();

      // Step 4: Create project with audio storage key
      createProjectMutation.mutate({
        title: newProjectName.trim(),
        audioFilename: audioFile.name,
        audioStorageKey: objectPath,
        textContent,
      });
    } catch (error: any) {
      toast.error(error.message || "Failed to upload audio");
    }
  };

  const resetForm = () => {
    setNewProjectName("");
    setTextFile(null);
    setAudioFile(null);
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background grain flex items-center justify-center">
        <div className="text-center">
          <div className="h-8 w-8 border-4 border-primary/30 border-t-primary rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading projects...</p>
        </div>
      </div>
    );
  }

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

          <div className="flex items-center gap-3">
            {user && (
              <div className="text-sm text-muted-foreground">
                {user.firstName || user.email}
              </div>
            )}
            <input
              ref={importInputRef}
              type="file"
              accept=".json,.logion.json"
              className="hidden"
              onChange={handleImportInputChange}
            />
            <Button
              data-testid="button-import-project"
              variant="outline"
              className="gap-2"
              disabled={isImporting}
              onClick={() => importInputRef.current?.click()}
            >
              <Download className="h-4 w-4" />
              {isImporting ? "Importing..." : "Import"}
            </Button>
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
                  <DialogDescription>
                    Upload your Greek text file and audio recording to start timestamping.
                  </DialogDescription>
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
                      accept=".txt,.md,text/plain,text/markdown,text/x-markdown"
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
                          {textDragOver ? "Drop to upload" : "Drop .txt or .md file here or click to browse"}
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
                    disabled={!newProjectName.trim() || !textFile || !audioFile || createProjectMutation.isPending}
                    onClick={handleCreateProject}
                  >
                    {createProjectMutation.isPending ? (
                      <>
                        <div className="h-4 w-4 border-2 border-current border-t-transparent rounded-full animate-spin mr-2" />
                        Creating...
                      </>
                    ) : textFile && audioFile ? (
                      <>
                        <Check className="h-4 w-4 mr-2" />
                        Create Project
                      </>
                    ) : (
                      <>
                        <Upload className="h-4 w-4 mr-2" />
                        Create Project
                      </>
                    )}
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
            <Button
              variant="ghost"
              size="icon"
              asChild
              data-testid="button-logout"
            >
              <a href="/api/logout" title="Sign Out">
                <LogOut className="h-4 w-4" />
              </a>
            </Button>
          </div>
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
            <Card
              key={project.id}
              data-testid={`card-project-${project.id}`}
              className="p-5 hover:shadow-lg hover:border-primary/30 transition-all duration-200 cursor-pointer group relative"
            >
              <Link href={`/project/${project.id}`}>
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
              </Link>

              <div className="flex items-center justify-between pt-3 border-t border-border">
                <div className="flex items-center gap-4 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {formatDuration(project.audioDurationMs)}
                  </span>
                  <span className="flex items-center gap-1">
                    <Calendar className="h-3 w-3" />
                    {new Date(project.updatedAt).toLocaleDateString()}
                  </span>
                </div>

                <Button
                  data-testid={`button-delete-project-${project.id}`}
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-muted-foreground hover:text-destructive opacity-0 group-hover:opacity-100 transition-all"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setDeleteTarget(project);
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </Card>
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

      <Dialog open={!!deleteTarget} onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-serif text-xl">Delete Project</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete "{deleteTarget?.title}"? This will permanently remove the project and all its timestamps. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              data-testid="button-cancel-delete"
              variant="outline"
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button
              data-testid="button-confirm-delete"
              variant="destructive"
              disabled={deleteProjectMutation.isPending}
              onClick={() => {
                if (deleteTarget) {
                  deleteProjectMutation.mutate(deleteTarget.id, {
                    onSuccess: () => setDeleteTarget(null),
                  });
                }
              }}
            >
              {deleteProjectMutation.isPending ? "Deleting..." : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function Home() {
  const { user, isLoading, isAuthenticated } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background grain flex items-center justify-center">
        <div className="text-center">
          <div className="h-8 w-8 border-4 border-primary/30 border-t-primary rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <LandingPage />;
  }

  return <ProjectsPage />;
}
