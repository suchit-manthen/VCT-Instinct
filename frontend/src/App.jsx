import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider, useAuth } from "./providers/AuthProvider";
import { ToastProvider } from "./providers/ToastProvider";
import { ScrollToTop, SiteLayout } from "./components/layout/SiteLayout";
import { LoadingState } from "./components/States";
import HomePage from "./pages/HomePage";
import GamesPage from "./pages/GamesPage";
import StartGamePage from "./pages/StartGamePage";
import GameplayPage from "./pages/GameplayPage";
import ResultsPage from "./pages/ResultsPage";
import LeaderboardPage from "./pages/LeaderboardPage";
import ProfilePage from "./pages/ProfilePage";
import { LoginPage, RegisterPage } from "./pages/AuthPages";
import StudioPage from "./pages/StudioPage";
import NotFoundPage from "./pages/NotFoundPage";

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
        <AuthProvider>
          <ToastProvider>
            <ScrollToTop />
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
          </ToastProvider>
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
