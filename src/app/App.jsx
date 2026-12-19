import { Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useStore } from '@/lib/store.js';
import { Spinner } from '@/components/ui/index.jsx';
import { lazyPage } from '@/lib/chunks.js';
import TopLayout from '@/components/layout/TopLayout.jsx';
import CourseLayout from '@/components/layout/CourseLayout.jsx';
import { AiJobsDock } from '@/components/ai/AiJobs.jsx';

// Pages are split into their own chunks and loaded on first visit (reloads once if the
// site was updated meanwhile and a chunk is gone).
const CoursesPage = lazyPage(() => import('@/pages/CoursesPage.jsx'));
const NewCoursePage = lazyPage(() => import('@/pages/NewCoursePage.jsx'));
const SettingsPage = lazyPage(() => import('@/pages/SettingsPage.jsx'));
const TodayPage = lazyPage(() => import('@/pages/course/TodayPage.jsx'));
const SyllabusPage = lazyPage(() => import('@/pages/course/SyllabusPage.jsx'));
const StudioPage = lazyPage(() => import('@/pages/course/StudioPage.jsx'));
const LibraryPage = lazyPage(() => import('@/pages/course/LibraryPage.jsx'));
const ItemPage = lazyPage(() => import('@/pages/course/ItemPage.jsx'));
const RevisePage = lazyPage(() => import('@/pages/course/RevisePage.jsx'));
const QuestionBankPage = lazyPage(() => import('@/pages/course/QuestionBankPage.jsx'));
const MegaBankPage = lazyPage(() => import('@/pages/course/MegaBankPage.jsx'));
const MockTestsPage = lazyPage(() => import('@/pages/course/MockTestsPage.jsx'));
const PracticePage = lazyPage(() => import('@/pages/course/PracticePage.jsx'));
const DataLakePage = lazyPage(() => import('@/pages/course/DataLakePage.jsx'));

function Loading() {
  return (
    <div className="flex h-full min-h-40 items-center justify-center text-slate-500">
      <Spinner size={22} />
    </div>
  );
}

const page = (C) => (
  <Suspense fallback={<Loading />}>
    <C />
  </Suspense>
);

export default function App() {
  const ready = useStore((s) => s.ready);
  if (!ready) return <Loading />;
  return (
    <>
    <Routes>
      <Route element={<TopLayout />}>
        <Route index element={page(CoursesPage)} />
        <Route path="new" element={page(NewCoursePage)} />
        <Route path="settings" element={page(SettingsPage)} />
      </Route>
      <Route path="c/:courseId" element={<CourseLayout />}>
        <Route index element={page(TodayPage)} />
        <Route path="syllabus" element={page(SyllabusPage)} />
        <Route path="studio" element={page(StudioPage)} />
        <Route path="library" element={page(LibraryPage)} />
        <Route path="library/:itemId" element={page(ItemPage)} />
        <Route path="revise" element={page(RevisePage)} />
        <Route path="mega" element={page(MegaBankPage)} />
        <Route path="bank" element={page(QuestionBankPage)} />
        <Route path="tests" element={page(MockTestsPage)} />
        <Route path="practice" element={page(PracticePage)} />
        <Route path="datalake" element={page(DataLakePage)} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    {/* Running AI prompts, reachable from every page */}
    <AiJobsDock />
    </>
  );
}
