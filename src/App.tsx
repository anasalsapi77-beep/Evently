import { lazy, Suspense, type ReactNode } from "react";
import "./App.css";
import {
  BrowserRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";

import { AuthProvider } from "./hooks/AuthProvider";
import AppErrorBoundary from "./components/AppErrorBoundary";
import RequireAuth from "./components/RequireAuth";
import RequireOrganizer from "./components/RequireOrganizer";
import RequireAdmin from "./components/RequireAdmin";
import { isSupabaseConfigured } from "./services/supabase";
import { useSiteMotion } from "./hooks/useSiteMotion";

const PortfolioDemo = lazy(() => import("./pages/PortfolioDemo"));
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

/** Fades each route in; keyed by pathname so every navigation replays it. */
function RouteStage({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return (
    <div key={pathname} className="route-stage">
      {children}
    </div>
  );
}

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

function SupabaseSetupNotice() {
  return (
    <main className="supabase-setup-page" role="status">
      <section className="supabase-setup-card">
        <span className="supabase-setup-kicker">LOCAL SETUP REQUIRED</span>
        <h1>Connect Evently to Supabase</h1>
        <p>
          The frontend is built, but this environment has no valid Supabase
          browser configuration. Add the public project settings to run the app.
        </p>
        <ol>
          <li>Copy <code>.env.example</code> to <code>.env.local</code>.</li>
          <li>
            Set <code>VITE_SUPABASE_URL</code> and{" "}
            <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> to your project values.
          </li>
          <li>Restart the Vite development server or rebuild the app.</li>
        </ol>
        <p className="supabase-setup-security">
          Use only the publishable key in the browser. Never put a service-role,
          secret, Stripe, or email-provider key in a VITE_ variable.
        </p>
      </section>
    </main>
  );
}

function App() {
  useSiteMotion();

  if (!isSupabaseConfigured) {
    return (
      <AppErrorBoundary>
        <BrowserRouter>
          <Suspense
            fallback={
              <div className="auth-loading" role="status">
                Loading Evently preview...
              </div>
            }
          >
            <RouteStage>
            <Routes>
              <Route path="/setup" element={<SupabaseSetupNotice />} />
              <Route path="*" element={<PortfolioDemo />} />
            </Routes>
            </RouteStage>
          </Suspense>
        </BrowserRouter>
      </AppErrorBoundary>
    );
  }

  return (
    <AppErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <Suspense
            fallback={
              <div className="auth-loading" role="status">
                Loading Evently...
              </div>
            }
          >
            <RouteStage>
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
            </RouteStage>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </AppErrorBoundary>
  );
}

export default App;
