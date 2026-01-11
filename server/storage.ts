import {
  projects,
  sections,
  lines,
  type Project,
  type InsertProject,
  type Section,
  type InsertSection,
  type Line,
  type InsertLine,
} from "@shared/schema";
import { db } from "./db";
import { eq, and, desc, asc } from "drizzle-orm";

// Storage interface for all CRUD operations
export interface IStorage {
  // Projects
  createProject(userId: string, project: InsertProject): Promise<Project>;
  getProject(id: string, userId: string): Promise<Project | undefined>;
  listProjects(userId: string): Promise<Project[]>;
  updateProject(id: string, userId: string, updates: Partial<InsertProject>): Promise<Project | undefined>;
  deleteProject(id: string, userId: string): Promise<boolean>;

  // Sections
  createSection(section: InsertSection): Promise<Section>;
  getSection(id: string): Promise<Section | undefined>;
  getSectionsByProject(projectId: string): Promise<Section[]>;
  updateSection(id: string, updates: Partial<InsertSection>): Promise<Section | undefined>;
  deleteSection(id: string): Promise<boolean>;
  appendLinesToSection(sectionId: string, texts: string[]): Promise<Line[]>;

  // Lines
  createLine(line: InsertLine): Promise<Line>;
  getLinesByProject(projectId: string): Promise<Line[]>;
  getLinesBySection(sectionId: string): Promise<Line[]>;
  getLine(id: string): Promise<Line | undefined>;
  updateLine(id: string, updates: Partial<InsertLine>): Promise<Line | undefined>;
  deleteLine(id: string): Promise<boolean>;
  bulkUpdateLinePositions(lineUpdates: { id: string; position: number }[]): Promise<void>;
  insertLineAfter(afterLineId: string, text: string): Promise<Line>;
}

export class DatabaseStorage implements IStorage {
  // Projects
  async createProject(userId: string, project: InsertProject): Promise<Project> {
    const [created] = await db
      .insert(projects)
      .values({ ...project, userId })
      .returning();
    return created;
  }

  async getProject(id: string, userId: string): Promise<Project | undefined> {
    const [project] = await db
      .select()
      .from(projects)
      .where(and(eq(projects.id, id), eq(projects.userId, userId)));
    return project;
  }

  async listProjects(userId: string): Promise<Project[]> {
    return db
      .select()
      .from(projects)
      .where(eq(projects.userId, userId))
      .orderBy(desc(projects.updatedAt));
  }

  async updateProject(
    id: string,
    userId: string,
    updates: Partial<InsertProject>
  ): Promise<Project | undefined> {
    const [updated] = await db
      .update(projects)
      .set({ ...updates, updatedAt: new Date() })
      .where(and(eq(projects.id, id), eq(projects.userId, userId)))
      .returning();
    return updated;
  }

  async deleteProject(id: string, userId: string): Promise<boolean> {
    const result = await db
      .delete(projects)
      .where(and(eq(projects.id, id), eq(projects.userId, userId)));
    return result.rowCount !== null && result.rowCount > 0;
  }

  // Sections
  async createSection(section: InsertSection): Promise<Section> {
    const [created] = await db.insert(sections).values(section).returning();
    return created;
  }

  async getSection(id: string): Promise<Section | undefined> {
    const [section] = await db.select().from(sections).where(eq(sections.id, id));
    return section;
  }

  async getSectionsByProject(projectId: string): Promise<Section[]> {
    return db
      .select()
      .from(sections)
      .where(eq(sections.projectId, projectId))
      .orderBy(asc(sections.position));
  }

  async updateSection(id: string, updates: Partial<InsertSection>): Promise<Section | undefined> {
    const [updated] = await db
      .update(sections)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(sections.id, id))
      .returning();
    return updated;
  }

  async deleteSection(id: string): Promise<boolean> {
    const result = await db.delete(sections).where(eq(sections.id, id));
    return result.rowCount !== null && result.rowCount > 0;
  }

  async appendLinesToSection(sectionId: string, texts: string[]): Promise<Line[]> {
    // Get the section to find the project ID
    const section = await this.getSection(sectionId);
    if (!section) {
      throw new Error("Section not found");
    }

    // Get all lines and sections in the project
    const projectLines = await this.getLinesByProject(section.projectId);
    const projectSections = await this.getSectionsByProject(section.projectId);
    
    // Find the lines in this section
    const sectionLines = projectLines.filter((l) => l.sectionId === sectionId);
    
    let basePosition: number;
    
    if (sectionLines.length > 0) {
      // If section has lines, insert after the last one
      basePosition = Math.max(...sectionLines.map((l) => l.position));
    } else {
      // Section is empty - find the correct position based on section order
      // Get all sections that come before this one
      const precedingSections = projectSections.filter((s) => s.position < section.position);
      
      // Find the highest line position in any preceding section
      const precedingSectionIds = new Set(precedingSections.map((s) => s.id));
      const linesInPrecedingSections = projectLines.filter((l) => precedingSectionIds.has(l.sectionId));
      
      if (linesInPrecedingSections.length > 0) {
        basePosition = Math.max(...linesInPrecedingSections.map((l) => l.position));
      } else {
        // No preceding sections have lines, start at position 0
        basePosition = 0;
      }
    }
    
    // Find lines with position > basePosition (lines that need to be shifted)
    const linesToShift = projectLines.filter((l) => l.position > basePosition);

    // Use a transaction to shift positions and insert new lines
    const newLines = await db.transaction(async (tx) => {
      // Shift all lines after the insertion point
      for (const line of linesToShift) {
        await tx
          .update(lines)
          .set({ position: line.position + texts.length, updatedAt: new Date() })
          .where(eq(lines.id, line.id));
      }

      // Insert the new lines
      const insertedLines: Line[] = [];
      for (let i = 0; i < texts.length; i++) {
        const [newLine] = await tx
          .insert(lines)
          .values({
            projectId: section.projectId,
            sectionId: sectionId,
            text: texts[i],
            startMs: null,
            endMs: null,
            position: basePosition + i + 1,
            needsReview: true,
          })
          .returning();
        insertedLines.push(newLine);
      }

      return insertedLines;
    });

    return newLines;
  }

  // Lines
  async createLine(line: InsertLine): Promise<Line> {
    const [created] = await db.insert(lines).values(line).returning();
    return created;
  }

  async getLinesByProject(projectId: string): Promise<Line[]> {
    return db
      .select()
      .from(lines)
      .where(eq(lines.projectId, projectId))
      .orderBy(asc(lines.position));
  }

  async getLinesBySection(sectionId: string): Promise<Line[]> {
    return db
      .select()
      .from(lines)
      .where(eq(lines.sectionId, sectionId))
      .orderBy(asc(lines.position));
  }

  async updateLine(id: string, updates: Partial<InsertLine>): Promise<Line | undefined> {
    const [updated] = await db
      .update(lines)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(lines.id, id))
      .returning();
    return updated;
  }

  async deleteLine(id: string): Promise<boolean> {
    const result = await db.delete(lines).where(eq(lines.id, id));
    return result.rowCount !== null && result.rowCount > 0;
  }

  async bulkUpdateLinePositions(lineUpdates: { id: string; position: number }[]): Promise<void> {
    // Update positions in a transaction
    await db.transaction(async (tx) => {
      for (const { id, position } of lineUpdates) {
        await tx
          .update(lines)
          .set({ position, updatedAt: new Date() })
          .where(eq(lines.id, id));
      }
    });
  }

  async getLine(id: string): Promise<Line | undefined> {
    const [line] = await db.select().from(lines).where(eq(lines.id, id));
    return line;
  }

  async insertLineAfter(afterLineId: string, text: string): Promise<Line> {
    // Get the line we're inserting after
    const afterLine = await this.getLine(afterLineId);
    if (!afterLine) {
      throw new Error("Line not found");
    }

    // Get all lines in the project with position > afterLine.position
    const projectLines = await this.getLinesByProject(afterLine.projectId);
    const linesToShift = projectLines.filter((l) => l.position > afterLine.position);

    // Use a transaction to shift positions and insert new line
    const [newLine] = await db.transaction(async (tx) => {
      // Shift all lines after the target line by 1
      for (const line of linesToShift) {
        await tx
          .update(lines)
          .set({ position: line.position + 1, updatedAt: new Date() })
          .where(eq(lines.id, line.id));
      }

      // Insert the new line
      return tx
        .insert(lines)
        .values({
          projectId: afterLine.projectId,
          sectionId: afterLine.sectionId,
          text,
          startMs: null,
          endMs: null,
          position: afterLine.position + 1,
          needsReview: true,
        })
        .returning();
    });

    return newLine;
  }
}

export const storage = new DatabaseStorage();
