import { sql, relations } from "drizzle-orm";
import { pgTable, text, varchar, timestamp, integer, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export * from "./models/auth";

import { users } from "./models/auth";

export const projects = pgTable("projects", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  audioFilename: text("audio_filename").notNull(),
  audioStorageKey: text("audio_storage_key"),
  audioDurationMs: integer("audio_duration_ms"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const sections = pgTable("sections", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  projectId: varchar("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  startMs: integer("start_ms"),
  endMs: integer("end_ms"),
  position: integer("position").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const subsections = pgTable("subsections", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  sectionId: varchar("section_id").notNull().references(() => sections.id, { onDelete: "cascade" }),
  projectId: varchar("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  startMs: integer("start_ms"),
  endMs: integer("end_ms"),
  position: integer("position").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const lines = pgTable("lines", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  projectId: varchar("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  sectionId: varchar("section_id").notNull().references(() => sections.id, { onDelete: "cascade" }),
  subsectionId: varchar("subsection_id").references(() => subsections.id, { onDelete: "set null" }),
  text: text("text").notNull(),
  startMs: integer("start_ms"),
  endMs: integer("end_ms"),
  position: integer("position").notNull(),
  needsReview: boolean("needs_review").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const projectsRelations = relations(projects, ({ one, many }) => ({
  user: one(users, {
    fields: [projects.userId],
    references: [users.id],
  }),
  sections: many(sections),
  subsections: many(subsections),
  lines: many(lines),
}));

export const sectionsRelations = relations(sections, ({ one, many }) => ({
  project: one(projects, {
    fields: [sections.projectId],
    references: [projects.id],
  }),
  subsections: many(subsections),
  lines: many(lines),
}));

export const subsectionsRelations = relations(subsections, ({ one, many }) => ({
  project: one(projects, {
    fields: [subsections.projectId],
    references: [projects.id],
  }),
  section: one(sections, {
    fields: [subsections.sectionId],
    references: [sections.id],
  }),
  lines: many(lines),
}));

export const linesRelations = relations(lines, ({ one }) => ({
  project: one(projects, {
    fields: [lines.projectId],
    references: [projects.id],
  }),
  section: one(sections, {
    fields: [lines.sectionId],
    references: [sections.id],
  }),
  subsection: one(subsections, {
    fields: [lines.subsectionId],
    references: [subsections.id],
  }),
}));

export const insertProjectSchema = createInsertSchema(projects).omit({
  id: true,
  userId: true,
  createdAt: true,
  updatedAt: true,
});

export const insertSectionSchema = createInsertSchema(sections).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertSubsectionSchema = createInsertSchema(subsections).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertLineSchema = createInsertSchema(lines).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type Project = typeof projects.$inferSelect;
export type InsertProject = z.infer<typeof insertProjectSchema>;

export type Section = typeof sections.$inferSelect;
export type InsertSection = z.infer<typeof insertSectionSchema>;

export type Subsection = typeof subsections.$inferSelect;
export type InsertSubsection = z.infer<typeof insertSubsectionSchema>;

export type Line = typeof lines.$inferSelect;
export type InsertLine = z.infer<typeof insertLineSchema>;
