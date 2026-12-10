import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import type { User } from '@supabase/supabase-js';
import {
  db,
  DEFAULT_APP_SETTINGS,
  ensureDefaultSettings,
  importSemesterSessionsLocal,
  markOverdueTasksDoneLocal,
  saveTaskLocal,
  softDeleteTaskLocal,
  toggleTaskDoneLocal,
  updateSettings,
  updateTaskProgressLocal,
} from './db/localDb';
import type {
  AppSettings,
  CampusPresetId,
  ParsedOuExcelResult,
  TaskItem,
} from './types/models';
import { getCurrentUser } from './lib/supabaseClient';
import { syncWithCloud } from './lib/syncEngine';
import { Layout, type NavTab } from './components/Layout';
import { DashboardPage } from './pages/DashboardPage';
import { SchedulePage } from './pages/SchedulePage';
import { TasksPage } from './pages/TasksPage';
import { SettingsPage } from './pages/SettingsPage';
import { TaskModal } from './components/TaskModal';
import { ExcelImportModal } from './components/ExcelImportModal';

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [now, setNow] = useState<Date>(() => new Date());
  const [user, setUser] = useState<User | null>(null);

  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);

  const tasks = useLiveQuery(() => db.tasks.toArray(), [], [] as TaskItem[]);
  const sessions = useLiveQuery(() => db.classSessions.toArray(), [], []);
  const syncLogs = useLiveQuery(
    () => db.syncLogs.orderBy('createdAt').reverse().toArray(),
    [],
    [],
  );
  const settingsRecord = useLiveQuery(() => db.settings.get('default'));
  const settings: AppSettings = settingsRecord ?? DEFAULT_APP_SETTINGS;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const refreshAuth = useCallback(async () => {
    const u = await getCurrentUser();
    setUser(u);
  }, []);

  const handleSyncNow = useCallback(async () => {
    setIsSyncing(true);
    try {
      const res = await syncWithCloud();
      showToast(res.message);
    } finally {
      setIsSyncing(false);
    }
  }, [showToast]);

  // Initial settings seed, auth load, and online/offline listeners
  useEffect(() => {
    void ensureDefaultSettings();
    void refreshAuth().then(() => {
      if (navigator.onLine) {
        void syncWithCloud();
      }
    });

    const onOnline = () => {
      setIsOnline(true);
      void syncWithCloud();
    };
    const onOffline = () => setIsOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    const ticker = window.setInterval(() => setNow(new Date()), 60_000);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.clearInterval(ticker);
    };
  }, [refreshAuth]);

  const dirtyCount = useMemo(() => {
    const dirtyTasks = tasks.filter((t) => t.dirty).length;
    const dirtySessions = sessions.filter((s) => s.dirty).length;
    return dirtyTasks + dirtySessions;
  }, [tasks, sessions]);

  const urgentCount = useMemo(
    () =>
      tasks.filter((t) => {
        if (t.deletedAt || t.status === 'done') return false;
        const diffHours = (new Date(t.dueAt).getTime() - now.getTime()) / 3600000;
        return diffHours <= 48;
      }).length,
    [tasks, now],
  );

  const courseOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of sessions) {
      if (!s.deletedAt && s.courseCode) set.add(s.courseCode);
    }
    return Array.from(set).sort();
  }, [sessions]);

  const handleSaveTask = async (
    payload: Omit<TaskItem, 'id' | 'updatedAt' | 'dirty'> & { id?: string },
  ) => {
    await saveTaskLocal(payload);
    showToast(payload.id ? 'Đã cập nhật Task!' : 'Đã thêm Task mới!');
    if (navigator.onLine) void syncWithCloud();
  };

  const handleToggleDone = async (task: TaskItem) => {
    await toggleTaskDoneLocal(task);
    if (navigator.onLine) void syncWithCloud();
  };

  const handleProgressChange = async (id: string, progress: number) => {
    await updateTaskProgressLocal(id, progress);
    if (navigator.onLine) void syncWithCloud();
  };

  const handleDeleteTask = async (id: string) => {
    await softDeleteTaskLocal(id);
    showToast('Đã xóa Task.');
    if (navigator.onLine) void syncWithCloud();
  };

  const handleMarkOverdueDone = async () => {
    const count = await markOverdueTasksDoneLocal(now);
    if (count > 0) {
      showToast(`Đã đánh dấu Hoàn thành cho ${count} bài quá hạn!`);
      if (navigator.onLine) void syncWithCloud();
    }
  };

  const handleConfirmExcelImport = async (
    result: ParsedOuExcelResult,
    preset: CampusPresetId,
  ) => {
    const { inserted } = await importSemesterSessionsLocal(
      result.semesterKey,
      result.sessions,
    );
    await updateSettings({
      campusPreset: preset,
      semesterKey: result.semesterKey,
    });
    showToast(
      `Đã nhập ${inserted} buổi học (${result.courses.length} môn, HK ${result.semesterKey})!`,
    );
    setActiveTab('schedule');
    if (navigator.onLine) void syncWithCloud();
  };

  const handleUpdateSettings = async (patch: Partial<AppSettings>) => {
    await updateSettings(patch);
    showToast('Đã lưu cài đặt.');
  };

  return (
    <>
      <Layout
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        isOnline={isOnline}
        isSyncing={isSyncing}
        dirtyCount={dirtyCount}
        urgentCount={urgentCount}
        onSyncNow={() => void handleSyncNow()}
      >
        {activeTab === 'dashboard' && (
          <DashboardPage
            now={now}
            sessions={sessions}
            tasks={tasks}
            lastSyncedAt={settings.lastSyncedAt}
            onAddTask={() => {
              setEditingTask(null);
              setTaskModalOpen(true);
            }}
            onOpenImport={() => setImportModalOpen(true)}
            onGoSchedule={() => setActiveTab('schedule')}
            onGoTasks={() => setActiveTab('tasks')}
            onToggleTaskDone={(t) => void handleToggleDone(t)}
            onTaskProgressChange={(id, p) => void handleProgressChange(id, p)}
            onEditTask={(t) => {
              setEditingTask(t);
              setTaskModalOpen(true);
            }}
            onDeleteTask={(id) => void handleDeleteTask(id)}
          />
        )}

        {activeTab === 'schedule' && (
          <SchedulePage
            sessions={sessions}
            onOpenImport={() => setImportModalOpen(true)}
          />
        )}

        {activeTab === 'tasks' && (
          <TasksPage
            now={now}
            tasks={tasks}
            onAddTask={() => {
              setEditingTask(null);
              setTaskModalOpen(true);
            }}
            onToggleDone={(t) => void handleToggleDone(t)}
            onProgressChange={(id, p) => void handleProgressChange(id, p)}
            onEditTask={(t) => {
              setEditingTask(t);
              setTaskModalOpen(true);
            }}
            onDeleteTask={(id) => void handleDeleteTask(id)}
            onMarkOverdueDone={() => void handleMarkOverdueDone()}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsPage
            settings={settings}
            user={user}
            syncLogs={syncLogs}
            onUpdateSettings={handleUpdateSettings}
            onSyncNow={handleSyncNow}
            onAuthChanged={refreshAuth}
          />
        )}
      </Layout>

      {/* Modals */}
      {taskModalOpen && (
        <TaskModal
          initialTask={editingTask}
          defaultReminderOffsets={settings.defaultReminderOffsets}
          courseOptions={courseOptions}
          onSave={handleSaveTask}
          onClose={() => {
            setTaskModalOpen(false);
            setEditingTask(null);
          }}
        />
      )}

      {importModalOpen && (
        <ExcelImportModal
          defaultPreset={settings.campusPreset}
          customHours={settings.customHours}
          onConfirmImport={handleConfirmExcelImport}
          onClose={() => setImportModalOpen(false)}
        />
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-20 md:bottom-6 right-4 left-4 md:left-auto md:max-w-sm z-50 px-4 py-3 rounded-2xl bg-slate-800/95 text-slate-100 text-xs sm:text-sm font-medium border border-slate-700 shadow-2xl backdrop-blur">
          {toast}
        </div>
      )}
    </>
  );
}

export default App;
