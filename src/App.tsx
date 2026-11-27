import { lazy, Suspense } from "react";
import "./App.css";
import {
  BrowserRouter,
  Route,
  Routes,
  useNavigate,
} from "react-router-dom";

import { AuthProvider } from "./hooks/AuthProvider";
import AppErrorBoundary from "./components/AppErrorBoundary";
import RequireAuth from "./components/RequireAuth";
import RequireOrganizer from "./components/RequireOrganizer";
import RequireAdmin from "./components/RequireAdmin";

const Home = lazy(() => import("./pages/Home"));
const EventDetails = lazy(() => import("./pages/EventDetails"));
const Login = lazy(() => import("./pages/Login"));
const SignUp = lazy(() => import("./pages/SignUp"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const ProfilePage = lazy(() => import("./pages/Profile"));
const MyBookings = lazy(() => import("./pages/MyBookings"));
const OrganizerDashboard = lazy(() => import("./pages/OrganizerDashboard"));
const CreateEvent = lazy(() => import("./pages/CreateEvent"));
const PaymentResult = lazy(() => import("./pages/PaymentResult"));
const OrganizerEventBookings = lazy(() => import("./pages/OrganizerEventBookings"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
const LegalPage = lazy(() => import("./pages/LegalPage"));

function NotFound() {
  const navigate = useNavigate();

  return (
    <main className="not-found">
      <span>404</span>
      <h1>Page not found</h1>
      <p>The page you are looking for doesn't exist.</p>
      <button onClick={() => navigate("/")}>Back to home</button>
    </main>
  );
}

function App() {
  return (
    <AppErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
        <Suspense fallback={<div className="auth-loading" role="status">Loading Evently...</div>}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/events/:id" element={<EventDetails />} />

            <Route
              path="/create-event"
              element={
                <RequireOrganizer>
                  <CreateEvent />
                </RequireOrganizer>
              }
            />
            <Route
              path="/organizer/events/:id/edit"
              element={
                <RequireOrganizer>
                  <CreateEvent />
                </RequireOrganizer>
              }
            />
            <Route
              path="/organizer-dashboard"
              element={
                <RequireOrganizer>
                  <OrganizerDashboard />
                </RequireOrganizer>
              }
            />
            <Route
              path="/organizer/events/:id/bookings"
              element={
                <RequireOrganizer>
                  <OrganizerEventBookings />
                </RequireOrganizer>
              }
            />
            <Route
              path="/admin"
              element={
                <RequireAdmin>
                  <AdminDashboard />
                </RequireAdmin>
              }
            />

            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<SignUp />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />

            <Route
              path="/profile"
              element={
                <RequireAuth>
                  <ProfilePage />
                </RequireAuth>
              }
            />
            <Route
              path="/my-bookings"
              element={
                <RequireAuth>
                  <MyBookings />
                </RequireAuth>
              }
            />
            <Route path="/legal/:document" element={<LegalPage />} />
            <Route
              path="/payment/result"
              element={
                <RequireAuth>
                  <PaymentResult />
                </RequireAuth>
              }
            />

            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </AppErrorBoundary>
  );
}

export default App;
