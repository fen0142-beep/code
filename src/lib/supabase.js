// 統一出口：資料庫存取函式已依功能拆到 src/lib/api/，這裡只負責轉出。
// 全站照舊 `import { ... } from '../lib/supabase'`，不用改。
// 新增函式：寫在 src/lib/api/ 對應檔案，並在下方對應的 export 清單補上名稱。

export {
  supabase,
  chunk,
  signIn,
  signOut,
} from './api/client'

export {
  getActiveEvents,
  getFriendRegistrationsByHost,
  getStudentEventStatuses,
  getStudentCarAssignments,
  getStudentById,
  checkDuplicate,
  submitRegistration,
  getRegistration,
  updateRegistration,
  kioskUpdateRegistration,
  kioskCheckinOtherTransport,
  setRegistrationIsDriver,
  submitFriendRegistration,
  getLeaderOverview,
} from './api/kioskPublic'

export {
  getAllEvents,
  createEvent,
  updateEvent,
  deleteEvent,
  archiveEvent,
  unarchiveEvent,
  toggleEventLock,
  getEventFields,
  saveEventFields,
  syncAttendDatesField,
  syncTimeSlotFields,
  cleanupOppositeMultiDayFields,
} from './api/events'

export { copyEventAsNew } from './api/eventCopy'

export {
  getTemplates,
  createTemplate,
  updateTemplate,
  deleteTemplate,
  getRecurringTemplates,
  createRecurringTemplate,
  updateRecurringTemplate,
  deleteRecurringTemplate,
  createEventFromTemplate,
  getExistingTemplateDates,
} from './api/templates'

export {
  getRegistrationsWithStudents,
  getRegistrationForCheckin,
  getGuestRegistrationForCheckin,
  checkIn,
  checkInAllCar,
  uncheckIn,
  checkInCarMember,
  uncheckInCarMember,
  checkInOtherTransport,
  uncheckInOtherTransport,
  getCheckinStats,
} from './api/checkin'

export {
  getSessionCheckinStats,
  getRegistrationForSessionCheckin,
  checkInSession,
  getEventSessionCheckins,
  uncheckInSession,
  walkinRegister,
  walkinAddSession,
} from './api/sessionCheckin'

export {
  createGuestRegistration,
  deleteRegistration,
  kioskCancelRegistration,
  logRegistrationChange,
  getEventChanges,
  ackCarChanges,
  recordExportTime,
} from './api/registrations'

export {
  setStudentActive,
  importStudents,
  updateStudentFull,
  refreshClassRoster,
  deactivateStudentsByIds,
  getAllStudents,
  generateSelfStudentId,
  getStudentForAdd,
  getStudentDeleteBlockers,
  deleteStudent,
} from './api/students'

export {
  upsertVolunteerProfile,
  getVolunteers,
  getEventVolunteers,
  setEventVolunteers,
  getMyEvents,
} from './api/volunteers'

export {
  getEventRegistrationsDetail,
  getCarArrangement,
  saveCarArrangement,
  getOtherDateCars,
  saveOtherDateCars,
  deleteOtherDateCarMember,
  getCarSmallOverrides,
  replaceCarSmallOverridesForEvent,
  getRegistrationBucketOverrides,
  upsertRegistrationBucketOverride,
} from './api/cars'

export {
  getHeadLeader,
  getSmallCarLeader,
  getSmallCarLeaders,
  setHeadLeader,
  setSmallCarLeader,
  setSmallCarLeaders,
} from './api/carLeaders'

export {
  getRelationshipGroups,
  createRelationshipGroup,
  updateRelationshipGroup,
  deleteRelationshipGroup,
} from './api/relationships'

export {
  getCarByToken,
  getChoreByToken,
  getLinkedCarsForLeader,
  getHeadLeaderByToken,
  isTokenExpired,
  getAllCarsProgressByToken,
  setTransportOverride,
  findLeaderByStudentId,
} from './api/leaderToken'

export {
  getMonks,
  createMonk,
  updateMonk,
  deleteMonk,
  checkInMonk,
  uncheckInMonk,
} from './api/monks'

export {
  listEventDonorFields,
  saveEventDonorFields,
  listEventDonors,
  addEventDonor,
  updateEventDonor,
  deleteEventDonor,
  bulkUpsertEventDonors,
  findStaleEventDonors,
  deleteEventDonorsByIds,
  getDonorForRegistration,
  getDonorForGuestRegistration,
} from './api/donors'

export {
  listEventDonorsForDayOf,
  updateEventDonorsDayOf,
} from './api/donorDayOf'

export {
  getEventSessions,
  saveEventSessions,
  getEventSessionFields,
  saveEventSessionFields,
} from './api/sessions'

export {
  getPublicActivities,
  getPublicActivity,
  uploadEventCoverImage,
} from './api/activities'

// 綜合看板（推動看板、分享看板、班級幹部）
export * from './api/dashboard'

// CTIS 批次匯入 Excel 匯出（設定、欄位對應記憶、手改格、親友學編）
export {
  getCtisSettings,
  saveCtisSettings,
  getCtisMemory,
  getCtisOverrides,
  saveCtisOverride,
  clearCtisOverride,
  getCtisExportData,
  assignCtisIdToGuest,
  setStudentCtisId,
  markExportedAsCtisRegistered,
  appendEventFields,
  getStudentBrief,
  applyTemplateCtisColumns,
} from './api/ctis'
