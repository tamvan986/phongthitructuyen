import {
  boolean,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";
import type { ExamParts, EssayScores, StudentAnswers } from "../exam-types";

export const teachers = pgTable("teachers", {
  id: serial("id").primaryKey(),
  username: varchar("username", { length: 64 }).notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  name: varchar("name", { length: 128 }).notNull(),
  role: varchar("role", { length: 16 }).notNull().default("teacher"),
  geminiApiKey: text("gemini_api_key"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const classes = pgTable("classes", {
  id: serial("id").primaryKey(),
  teacherId: integer("teacher_id")
    .notNull()
    .references(() => teachers.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 128 }).notNull(),
  accessCode: varchar("access_code", { length: 64 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const students = pgTable("students", {
  id: serial("id").primaryKey(),
  classId: integer("class_id")
    .notNull()
    .references(() => classes.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 128 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const exams = pgTable("exams", {
  id: serial("id").primaryKey(),
  teacherId: integer("teacher_id")
    .notNull()
    .references(() => teachers.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 256 }).notNull(),
  subject: varchar("subject", { length: 32 }).notNull().default("Toán"),
  grade: varchar("grade", { length: 16 }).notNull().default("12"),
  durationMinutes: integer("duration_minutes").notNull().default(45),
  totalPoints: numeric("total_points", { precision: 5, scale: 2 })
    .notNull()
    .default("10"),
  status: varchar("status", { length: 16 }).notNull().default("draft"),
  parts: jsonb("parts").$type<ExamParts>().notNull().default({
    mcq: [],
    tf: [],
    short: [],
    essay: [],
  }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const rooms = pgTable("rooms", {
  id: serial("id").primaryKey(),
  examId: integer("exam_id")
    .notNull()
    .references(() => exams.id, { onDelete: "cascade" }),
  classId: integer("class_id")
    .notNull()
    .references(() => classes.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 256 }).notNull(),
  durationMinutes: integer("duration_minutes").notNull().default(45),
  openAt: timestamp("open_at"),
  closeAt: timestamp("close_at"),
  code: varchar("code", { length: 32 }).notNull().unique(),
  shuffleQuestions: boolean("shuffle_questions").notNull().default(false),
  shuffleAnswers: boolean("shuffle_answers").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const submissions = pgTable("submissions", {
  id: serial("id").primaryKey(),
  roomId: integer("room_id")
    .notNull()
    .references(() => rooms.id, { onDelete: "cascade" }),
  studentName: varchar("student_name", { length: 128 }).notNull(),
  classId: integer("class_id")
    .notNull()
    .references(() => classes.id, { onDelete: "cascade" }),
  answers: jsonb("answers").$type<StudentAnswers>().notNull().default({}),
  autoScore: numeric("auto_score", { precision: 6, scale: 3 }),
  essayScores: jsonb("essay_scores").$type<EssayScores>().notNull().default({}),
  totalScore: numeric("total_score", { precision: 6, scale: 3 }),
  submittedAt: timestamp("submitted_at").notNull().defaultNow(),
});
