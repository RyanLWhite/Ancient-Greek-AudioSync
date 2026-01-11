export interface Line {
  id: string;
  sectionId: string;
  position: number;
  text: string;
  startMs: number | null;
  endMs: number | null;
  needsReview: boolean;
}

export interface Section {
  id: string;
  title: string;
  startMs: number | null;
  endMs: number | null;
  lineIds: string[];
}

export interface Project {
  id: string;
  title: string;
  audioFilename: string;
  audioDurationMs: number;
  createdAt: string;
  updatedAt: string;
}

export const mockProject: Project = {
  id: "proj-1",
  title: "Iliad Book 1",
  audioFilename: "iliad_book1.mp3",
  audioDurationMs: 1845000,
  createdAt: "2026-01-10T10:00:00Z",
  updatedAt: "2026-01-11T14:30:00Z",
};

export const mockSections: Section[] = [
  {
    id: "sec-1",
    title: "## Invocation to the Muse",
    startMs: 0,
    endMs: 45000,
    lineIds: ["line-1", "line-2", "line-3", "line-4", "line-5"],
  },
  {
    id: "sec-2",
    title: "## Chryses Appeals to the Greeks",
    startMs: 45000,
    endMs: 120000,
    lineIds: ["line-6", "line-7", "line-8", "line-9", "line-10", "line-11"],
  },
  {
    id: "sec-3",
    title: "## Agamemnon's Refusal",
    startMs: 120000,
    endMs: null,
    lineIds: ["line-12", "line-13", "line-14", "line-15"],
  },
];

export const mockLines: Line[] = [
  {
    id: "line-1",
    sectionId: "sec-1",
    position: 1,
    text: "Μῆνιν ἄειδε, θεά, Πηληϊάδεω Ἀχιλῆος",
    startMs: 0,
    endMs: 8500,
    needsReview: false,
  },
  {
    id: "line-2",
    sectionId: "sec-1",
    position: 2,
    text: "οὐλομένην, ἣ μυρί᾽ Ἀχαιοῖς ἄλγε᾽ ἔθηκε,",
    startMs: 8500,
    endMs: 16200,
    needsReview: false,
  },
  {
    id: "line-3",
    sectionId: "sec-1",
    position: 3,
    text: "πολλὰς δ᾽ ἰφθίμους ψυχὰς Ἄϊδι προΐαψεν",
    startMs: 16200,
    endMs: 24800,
    needsReview: false,
  },
  {
    id: "line-4",
    sectionId: "sec-1",
    position: 4,
    text: "ἡρώων, αὐτοὺς δὲ ἑλώρια τεῦχε κύνεσσιν",
    startMs: 24800,
    endMs: 33500,
    needsReview: false,
  },
  {
    id: "line-5",
    sectionId: "sec-1",
    position: 5,
    text: "οἰωνοῖσί τε πᾶσι· Διὸς δ᾽ ἐτελείετο βουλή·",
    startMs: 33500,
    endMs: 45000,
    needsReview: false,
  },
  {
    id: "line-6",
    sectionId: "sec-2",
    position: 6,
    text: "ἐξ οὗ δὴ τὰ πρῶτα διαστήτην ἐρίσαντε",
    startMs: 45000,
    endMs: 53200,
    needsReview: false,
  },
  {
    id: "line-7",
    sectionId: "sec-2",
    position: 7,
    text: "Ἀτρεΐδης τε ἄναξ ἀνδρῶν καὶ δῖος Ἀχιλλεύς.",
    startMs: 53200,
    endMs: 62800,
    needsReview: false,
  },
  {
    id: "line-8",
    sectionId: "sec-2",
    position: 8,
    text: "τίς τ᾽ ἄρ σφωε θεῶν ἔριδι ξυνέηκε μάχεσθαι;",
    startMs: 62800,
    endMs: 72500,
    needsReview: true,
  },
  {
    id: "line-9",
    sectionId: "sec-2",
    position: 9,
    text: "Λητοῦς καὶ Διὸς υἱός· ὃ γὰρ βασιλῆϊ χολωθεὶς",
    startMs: 72500,
    endMs: 83000,
    needsReview: false,
  },
  {
    id: "line-10",
    sectionId: "sec-2",
    position: 10,
    text: "νοῦσον ἀνὰ στρατὸν ὦρσε κακήν, ὀλέκοντο δὲ λαοί,",
    startMs: 83000,
    endMs: 95500,
    needsReview: false,
  },
  {
    id: "line-11",
    sectionId: "sec-2",
    position: 11,
    text: "οὕνεκα τὸν Χρύσην ἠτίμασ᾽ ἀρητῆρα",
    startMs: 95500,
    endMs: 120000,
    needsReview: false,
  },
  {
    id: "line-12",
    sectionId: "sec-3",
    position: 12,
    text: "Ἀτρεΐδης· ὃ γὰρ ἦλθε θοὰς ἐπὶ νῆας Ἀχαιῶν",
    startMs: 120000,
    endMs: 132000,
    needsReview: false,
  },
  {
    id: "line-13",
    sectionId: "sec-3",
    position: 13,
    text: "λυσόμενός τε θύγατρα φέρων τ᾽ ἀπερείσι᾽ ἄποινα,",
    startMs: 132000,
    endMs: null,
    needsReview: true,
  },
  {
    id: "line-14",
    sectionId: "sec-3",
    position: 14,
    text: "στέμματ᾽ ἔχων ἐν χερσὶν ἑκηβόλου Ἀπόλλωνος",
    startMs: null,
    endMs: null,
    needsReview: true,
  },
  {
    id: "line-15",
    sectionId: "sec-3",
    position: 15,
    text: "χρυσέῳ ἀνὰ σκήπτρῳ, καὶ λίσσετο πάντας Ἀχαιούς,",
    startMs: null,
    endMs: null,
    needsReview: true,
  },
];

export const mockProjects: Project[] = [
  mockProject,
  {
    id: "proj-2",
    title: "Odyssey Book 1",
    audioFilename: "odyssey_book1.mp3",
    audioDurationMs: 2100000,
    createdAt: "2026-01-05T09:00:00Z",
    updatedAt: "2026-01-08T16:45:00Z",
  },
  {
    id: "proj-3",
    title: "Plato's Apology",
    audioFilename: "apology.mp3",
    audioDurationMs: 3600000,
    createdAt: "2025-12-20T11:00:00Z",
    updatedAt: "2025-12-28T10:00:00Z",
  },
];

export function formatTime(ms: number | null): string {
  if (ms === null) return "--:--";
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const milliseconds = Math.floor((ms % 1000) / 10);
  return `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}.${milliseconds.toString().padStart(2, "0")}`;
}

export function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
  }
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}
