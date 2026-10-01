// Re-export admin actions cho teacher route. Server actions kiểm role
// động qua getSessionContext — cùng codepath, cả admin và teacher active
// đều pass. Không nhân bản logic để tránh drift.
export {
  createLessonAction,
  updateLessonAction,
  archiveLessonAction,
  grantLessonToClassAction,
  grantLessonToStudentAction,
  revokeLessonFromClassAction,
  revokeLessonFromStudentAction,
} from "@/app/(dashboard)/admin/lessons/actions";
