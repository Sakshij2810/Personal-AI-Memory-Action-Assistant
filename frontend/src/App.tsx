import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";
import { useEffect, useState } from "react";
import { Toaster } from "sonner";

import Home from "./views/Home/Home";
import Dashboard from "./views/Dashboard/Dashboard";
import UploadImages from "./views/MediaUploads/UploadImages";
import ImageGallery from "./views/Storage/ImageGallery";
import { REACT_APP_NAV_ROUTES } from "./Router/AppNavigation";
import { useCurrentUser } from "./hooks/useAuth";
import PageLayout from "./Layouts/PageLayout";
import PeopleRecognition from "./views/PeopleRecognition/PeopleRecognition";
import PersonGallery from "./views/People/PersonGallery";
import PeopleDirectory from "./views/People/PeopleDirectory";
import MemoryChat from "./views/MemoryChat/MemoryChat";
import VoiceDiagnostics from "./views/MemoryChat/VoiceDiagnostics";
import DocumentIntelligence from "./views/DocumentIntelligence/DocumentIntelligence";
import MediaLibrary from "./views/MediaLibrary/MediaLibrary";
import { useTheme } from "./contexts/ThemeContext";
import AdminDashboard from "./views/Admin/AdminDashboard";
import Me from "./views/Profile/Me";

// ---------------------------- Startup Loader ----------------------------

function BackendStartupScreen() {
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setElapsedSeconds((seconds) => seconds + 1);
    }, 1000);

    return () => window.clearInterval(interval);
  }, []);

  const minutes = Math.floor(elapsedSeconds / 60)
    .toString()
    .padStart(2, "0");

  const seconds = (elapsedSeconds % 60).toString().padStart(2, "0");

  return (
    <main className="fixed inset-0 z-[99999] flex min-h-screen items-center justify-center overflow-hidden bg-[#080808] px-6 text-white">
      {/* Subtle background effects */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute left-1/2 top-1/2 h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/[0.035] blur-[110px]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_0%,#080808_75%)]" />
      </div>

      <div className="relative z-10 flex w-full max-w-lg flex-col items-center text-center">
        {/* Logo */}
        <div className="mb-14 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/20 bg-white/[0.06] text-2xl font-semibold">
            M
          </div>

          <span className="text-xl font-semibold tracking-tight">
            memosphere<span className="text-neutral-500">ai</span>
          </span>
        </div>

        {/* Animated loader */}
        <div className="relative mb-9 flex h-28 w-28 items-center justify-center">
          <div className="absolute inset-0 rounded-full border border-white/10" />

          <div className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-white/90" />

          <div className="absolute inset-3 rounded-full border border-white/10" />

          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-white/[0.07] text-3xl font-light">
            M
          </div>
        </div>

        {/* Message */}
        <p className="mb-3 text-xs font-medium uppercase tracking-[0.3em] text-neutral-500">
          Initializing services
        </p>

        <h1 className="mb-4 text-3xl font-semibold tracking-tight sm:text-4xl">
          Waking up your
          <br />
          intelligent space.
        </h1>

        <p className="max-w-md text-sm leading-7 text-neutral-400 sm:text-base">
          MemoSphereAI is starting its backend services. Our free hosting
          environment may need a few minutes to become ready.
        </p>

        {/* Timer */}
        <div className="mt-10 rounded-2xl border border-white/10 bg-white/[0.04] px-10 py-5">
          <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.25em] text-neutral-500">
            Time elapsed
          </p>

          <p
            className="font-mono text-4xl font-medium tracking-wider tabular-nums"
            aria-live="off"
          >
            {minutes}:{seconds}
          </p>
        </div>

        {/* Indeterminate progress */}
        <div className="mt-9 h-[2px] w-full max-w-xs overflow-hidden rounded-full bg-white/10">
          <div className="h-full w-1/3 animate-[startup-progress_1.8s_ease-in-out_infinite] rounded-full bg-white" />
        </div>

        <p className="mt-6 text-xs leading-6 text-neutral-500">
          Please keep this page open.
          <br />
          You'll be redirected automatically when everything is ready.
        </p>

        {/* Footer */}
        <div className="mt-16 flex items-center gap-2 text-[11px] tracking-wide text-neutral-600">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-neutral-400" />
          SECURELY CONNECTING TO MEMOSPHEREAI
        </div>
      </div>

      <style>{`
        @keyframes startup-progress {
          0% {
            transform: translateX(-120%);
          }
          100% {
            transform: translateX(420%);
          }
        }
      `}</style>
    </main>
  );
}

// ---------------------------- Error Screen ----------------------------

function BackendErrorScreen() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#080808] px-6 text-white">
      <div className="max-w-md text-center">
        <div className="mb-6 text-4xl">!</div>

        <h1 className="mb-3 text-2xl font-semibold">Unable to connect</h1>

        <p className="mb-8 text-sm leading-7 text-neutral-400">
          We couldn't connect to MemoSphereAI. The server may still be
          unavailable, or your connection may have been interrupted. Please try
          again.
        </p>

        <button
          onClick={() => window.location.reload()}
          className="rounded-xl border border-white bg-white px-6 py-3 text-sm font-medium text-black transition hover:bg-neutral-200"
        >
          Try again
        </button>
      </div>
    </main>
  );
}

// ---------------------------- PersonGallery Route ----------------------------

function PersonGalleryRoute() {
  const { personId } = useParams();
  const navigate = useNavigate();

  if (!personId) {
    return <Navigate to="/people" replace />;
  }

  return (
    <PersonGallery personId={personId} onBack={() => navigate("/people")} />
  );
}

// ---------------------------- App Route ----------------------------

function App() {
  const { theme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const { data, isPending, isError } = useCurrentUser();

  // Our API response contains { user: ... }
  const user = data?.user ?? null;

  // Always keep the public homepage accessible while the backend starts.
  // Show the startup screen only on other routes.
  if (isPending && location.pathname !== "/") {
    return <BackendStartupScreen />;
  }

  // Preserve the existing public homepage behavior.
  if (isError && location.pathname !== "/") {
    return <BackendErrorScreen />;
  }

  return (
    <>
      <Toaster
        position="top-right"
        richColors
        closeButton
        duration={3000}
        theme={theme}
      />

      <Routes>
        <Route path="/voice-diagnostics" element={<VoiceDiagnostics />} />

        {/* ------------------- Home ------------------- */}
        <Route
          path="/"
          element={
            user ? (
              <Navigate to={REACT_APP_NAV_ROUTES.dashboard} replace />
            ) : (
              <Home />
            )
          }
        />

        {/* ------------------- Shared authenticated layout ------------------- */}
        <Route
          element={
            user ? <PageLayout user={user} /> : <Navigate to="/" replace />
          }
        >
          {/* Admin Dashboard */}
          <Route
            path={REACT_APP_NAV_ROUTES.admin}
            element={
              user?.is_admin ? (
                <AdminDashboard />
              ) : (
                <Navigate to={REACT_APP_NAV_ROUTES.dashboard} replace />
              )
            }
          />

          {/* Profile */}
          <Route path={REACT_APP_NAV_ROUTES.me} element={<Me user={user!} />} />

          {/* Dashboard */}
          <Route
            path={REACT_APP_NAV_ROUTES.dashboard}
            element={<Dashboard user={user!} />}
          />

          {/* Media Uploads */}
          <Route
            path={REACT_APP_NAV_ROUTES.upload_images}
            element={<UploadImages />}
          />

          {/* Image Gallery */}
          <Route
            path={REACT_APP_NAV_ROUTES.image_gallery}
            element={<ImageGallery />}
          />

          {/* Audio & Video Library */}
          <Route
            path={REACT_APP_NAV_ROUTES.audio_video_library}
            element={<MediaLibrary />}
          />

          {/* People Recognition */}
          <Route
            path={REACT_APP_NAV_ROUTES.people_recognition}
            element={<PeopleRecognition />}
          />

          {/* People Directory */}
          <Route
            path={REACT_APP_NAV_ROUTES.people_directory}
            element={
              <PeopleDirectory
                onSelectPerson={(personId) => {
                  navigate(`/people/${personId}`);
                }}
              />
            }
          />

          {/* Person Gallery */}
          <Route path="/people/:personId" element={<PersonGalleryRoute />} />

          {/* Memory Chat */}
          <Route
            path={REACT_APP_NAV_ROUTES.memory_search}
            element={<MemoryChat />}
          />

          {/* Document Intelligence */}
          <Route
            path={REACT_APP_NAV_ROUTES.document_intelligence}
            element={<DocumentIntelligence />}
          />
        </Route>
      </Routes>
    </>
  );
}

export default App;
