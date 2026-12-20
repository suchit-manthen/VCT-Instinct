import { Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider, useAuth } from "./providers/AuthProvider";
import { ToastProvider } from "./providers/ToastProvider";
import { ScrollToTop, SiteLayout } from "./components/layout/SiteLayout";
import { LoadingState } from "./components/States";
import HomePage from "./pages/HomePage";
import GameplayPage from "./pages/GameplayPage";

const GamesPage = lazy(() => import("./pages/GamesPage"));
const StartGamePage = lazy(() => import("./pages/StartGamePage"));
const ResultsPage = lazy(() => import("./pages/ResultsPage"));
const LeaderboardPage = lazy(() => import("./pages/LeaderboardPage"));
const ProfilePage = lazy(() => import("./pages/ProfilePage"));
const LoginPage = lazy(() => import("./pages/AuthPages").then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() =>
  import("./pages/AuthPages").then((m) => ({ default: m.RegisterPage })),
);
const StudioPage = lazy(() => import("./pages/StudioPage"));
const NotFoundPage = lazy(() => import("./pages/NotFoundPage"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: 0,
    },
  },
});

function MyProfileRedirect() {
  const { user, loading, isAuthenticated } = useAuth();
  if (loading) return <LoadingState label="Opening profile" full />;
  if (!isAuthenticated) return <Navigate to="/login" state={{ from: "/profile" }} replace />;
  return <Navigate to={`/profile/${user.username}`} replace />;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ToastProvider>
          <AuthProvider>
            <ScrollToTop />
            <Suspense fallback={<LoadingState label="Loading view" full />}>
              <Routes>
                <Route element={<SiteLayout />}>
                  <Route index element={<HomePage />} />
                  <Route path="games" element={<GamesPage />} />
                  <Route path="play/:slug" element={<StartGamePage />} />
                  <Route path="results/:sessionId" element={<ResultsPage />} />
                  <Route path="leaderboard" element={<LeaderboardPage />} />
                  <Route path="profile" element={<MyProfileRedirect />} />
                  <Route path="profile/:username" element={<ProfilePage />} />
                  <Route path="login" element={<LoginPage />} />
                  <Route path="register" element={<RegisterPage />} />
                  <Route path="studio" element={<StudioPage />} />
                  <Route path="*" element={<NotFoundPage />} />
                </Route>
                <Route path="/session/:sessionId" element={<GameplayPage />} />
              </Routes>
            </Suspense>
          </AuthProvider>
        </ToastProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
