import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";
import { Toaster } from "sonner";
import BackendStartupScreen from "./components/Loader/BackendStartupScreen";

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
