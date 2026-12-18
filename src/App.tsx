import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import {
  ArrowUpRight,
  BookOpenCheck,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock3,
  GraduationCap,
  History,
  LoaderCircle,
  LogOut,
  MapPin,
  Navigation,
  Search,
  ShieldCheck,
  Sparkles,
  UsersRound,
  XCircle,
} from "lucide-react";
import { supabase } from "./lib/supabase";
import "./App.css";

type Attendance = {
  id: string;
  recorded_at: string;
  latitude: number;
  longitude: number;
  accuracy_m: number | null;
  distance_m: number | null;
  within_school: boolean | null;
  checkout_at?: string | null;
  checkout_latitude?: number | null;
  checkout_longitude?: number | null;
  checkout_accuracy_m?: number | null;
  checkout_distance_m?: number | null;
  checkout_within_school?: boolean | null;
  teacher_id?: string;
  teacher_name?: string;
};

type SchoolSettings = { school_name: string; allowed_radius_m: number };

const demoRecords: Attendance[] = [
  {
    id: "demo-1",
    recorded_at: new Date().toISOString(),
    latitude: 0,
    longitude: 0,
    accuracy_m: 12,
    distance_m: 84,
    within_school: true,
  },
  {
    id: "demo-2",
    recorded_at: new Date(Date.now() - 86400000).toISOString(),
    latitude: 0,
    longitude: 0,
    accuracy_m: 18,
    distance_m: 126,
    within_school: true,
  },
  {
    id: "demo-3",
    recorded_at: new Date(Date.now() - 172800000).toISOString(),
    latitude: 0,
    longitude: 0,
    accuracy_m: 9,
    distance_m: 1850,
    within_school: false,
  },
];

function formatTime(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date(value));
}

function isToday(value: string) {
  return new Date(value).toDateString() === new Date().toDateString();
}

function formatDistance(distance: number | null) {
  if (distance === null) return "—";
  return distance < 1000
    ? `${Math.round(distance)} m`
    : `${(distance / 1000).toFixed(1)} km`;
}

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const [authLoading, setAuthLoading] = useState(Boolean(supabase));
  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [activeTab, setActiveTab] = useState<"today" | "history" | "school">(
    "today",
  );
  const [userRole, setUserRole] = useState<"teacher" | "admin">("teacher");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [attendanceBusy, setAttendanceBusy] = useState(false);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [notice, setNotice] = useState<{
    type: "success" | "error" | "info";
    text: string;
  } | null>(null);
  const [records, setRecords] = useState<Attendance[]>([]);
  const [schoolRecords, setSchoolRecords] = useState<Attendance[]>([]);
  const [school, setSchool] = useState<SchoolSettings | null>(null);
  const [dataLoading, setDataLoading] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (active) {
        setUser(data.session?.user ?? null);
        setAuthLoading(false);
      }
    });
    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setUser(session?.user ?? null);
        setAuthLoading(false);
        setDemoMode(false);
      },
    );
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const loadDashboardData = useCallback(async () => {
    if (!supabase || !user) return;
    setDataLoading(true);
    const [profileResult, schoolResult] = await Promise.all([
      supabase.from("profiles").select("role").eq("id", user.id).maybeSingle(),
      supabase
        .from("school_settings")
        .select("school_name, allowed_radius_m")
        .eq("id", true)
        .maybeSingle(),
    ]);
    const nextRole = profileResult.data?.role === "admin" ? "admin" : "teacher";
    setUserRole(nextRole);
    if (profileResult.error)
      setNotice({ type: "error", text: profileResult.error.message });
    const attendanceResult = await supabase
      .from("attendance_records")
      .select(
        "id, recorded_at, latitude, longitude, accuracy_m, distance_m, within_school, checkout_at, checkout_latitude, checkout_longitude, checkout_accuracy_m, checkout_distance_m, checkout_within_school",
      )
      .order("recorded_at", { ascending: false })
      .limit(30);
    if (attendanceResult.error)
      setNotice({ type: "error", text: attendanceResult.error.message });
    else setRecords((attendanceResult.data ?? []) as Attendance[]);
    if (schoolResult.error)
      setNotice({ type: "error", text: schoolResult.error.message });
    else setSchool(schoolResult.data as SchoolSettings | null);
    if (nextRole === "admin") {
      const [allAttendanceResult, teachersResult] = await Promise.all([
        supabase
          .from("attendance_records")
          .select(
            "id, teacher_id, recorded_at, distance_m, within_school, checkout_at, checkout_distance_m, checkout_within_school",
          )
          .order("recorded_at", { ascending: false })
          .limit(200),
        supabase.from("profiles").select("id, full_name"),
      ]);
      if (allAttendanceResult.error) {
        setNotice({ type: "error", text: allAttendanceResult.error.message });
        setSchoolRecords([]);
      } else if (teachersResult.error) {
        setNotice({ type: "error", text: teachersResult.error.message });
        setSchoolRecords([]);
      } else {
        const teacherNames = new Map(
          (teachersResult.data ?? []).map((teacher) => [
            teacher.id,
            teacher.full_name,
          ]),
        );
        setSchoolRecords(
          (allAttendanceResult.data ?? []).map((record) => ({
            ...record,
            teacher_name:
              teacherNames.get(record.teacher_id) ||
              `Teacher ${record.teacher_id.slice(0, 8)}`,
          })) as Attendance[],
        );
      }
    } else {
      setSchoolRecords([]);
    }
    setDataLoading(false);
  }, [user]);

  useEffect(() => {
    if (user) void loadDashboardData();
  }, [user, loadDashboardData]);

  const todayRecord = useMemo(() => {
    const today = new Date().toDateString();
    return (
      records.find(
        (record) => new Date(record.recorded_at).toDateString() === today,
      ) ?? null
    );
  }, [records]);
  const name =
    user?.user_metadata?.full_name ||
    user?.email?.split("@")[0] ||
    "Alex Morgan";
  const visibleRecords = demoMode ? demoRecords : records;
  const displayedSchoolName = school?.school_name || "Your school";

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setAuthBusy(true);
    setNotice(null);
    const result =
      authMode === "signup"
        ? await supabase.auth.signUp({
            email,
            password,
            options: { data: { full_name: fullName.trim() } },
          })
        : await supabase.auth.signInWithPassword({ email, password });
    setAuthBusy(false);
    if (result.error) {
      setNotice({ type: "error", text: result.error.message });
      return;
    }
    if (authMode === "signup" && !result.data.session) {
      setNotice({
        type: "success",
        text: "Account created. Check your email to confirm your address, then sign in.",
      });
    }
  }

  async function submitAttendance() {
    if (!supabase || !user) return;
    const client = supabase;
    setNotice(null);
    if (!navigator.geolocation) {
      setNotice({
        type: "error",
        text: "Location is not available in this browser. Try a supported mobile browser.",
      });
      return;
    }
    setAttendanceBusy(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude, accuracy } = position.coords;
        const { error } = await client
          .from("attendance_records")
          .insert({ latitude, longitude, accuracy_m: Math.round(accuracy) });
        setAttendanceBusy(false);
        if (error) {
          setNotice({ type: "error", text: error.message });
          return;
        }
        setNotice({
          type: "success",
          text: "Attendance submitted. Your distance is calculated from the school location.",
        });
        await loadDashboardData();
      },
      (error) => {
        setAttendanceBusy(false);
        const message =
          error.code === error.PERMISSION_DENIED
            ? "Location permission was denied. Allow location access in your browser settings to submit attendance."
            : error.code === error.TIMEOUT
              ? "Could not get a location fix in time. Move to an open area and try again."
              : "Unable to determine your location. Check that location services are enabled and try again.";
        setNotice({ type: "error", text: message });
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  }

  async function submitCheckout() {
    if (!supabase || !user || !todayRecord || todayRecord.checkout_at) return;
    const client = supabase;
    const openRecord = todayRecord;
    setNotice(null);
    if (!navigator.geolocation) {
      setNotice({
        type: "error",
        text: "Location is not available in this browser. Try a supported mobile browser.",
      });
      return;
    }
    setCheckoutBusy(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude, accuracy } = position.coords;
        const { error } = await client
          .from("attendance_records")
          .update({
            checkout_latitude: latitude,
            checkout_longitude: longitude,
            checkout_accuracy_m: Math.round(accuracy),
          })
          .eq("id", openRecord.id)
          .is("checkout_at", null);
        setCheckoutBusy(false);
        if (error) {
          setNotice({ type: "error", text: error.message });
          return;
        }
        setNotice({
          type: "success",
          text: "Checked out. Your checkout time and distance from school have been recorded.",
        });
        await loadDashboardData();
      },
      (error) => {
        setCheckoutBusy(false);
        const message =
          error.code === error.PERMISSION_DENIED
            ? "Location permission was denied. Allow location access to check out."
            : error.code === error.TIMEOUT
              ? "Could not get a location fix in time. Move to an open area and try again."
              : "Unable to determine your location. Check that location services are enabled and try again.";
        setNotice({ type: "error", text: message });
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  }

  async function signOut() {
    if (demoMode) {
      setDemoMode(false);
      setActiveTab("today");
      return;
    }
    await supabase?.auth.signOut();
    setRecords([]);
    setSchoolRecords([]);
    setSchool(null);
    setUserRole("teacher");
  }

  if (authLoading)
    return (
      <main className="loading-screen">
        <LoaderCircle className="spin" size={28} />
        <span>Getting your workspace ready…</span>
      </main>
    );

  if (!user && !demoMode) {
    return (
      <main className="auth-page">
        <section className="auth-story">
          <div className="brand">
            <div className="brand-mark">
              <GraduationCap size={22} />
            </div>
            <span>
              rollcall<span className="brand-dot">.</span>
            </span>
          </div>
          <div className="story-copy">
            <div className="eyebrow">
              <Sparkles size={14} /> A better school day starts here
            </div>
            <h1>
              Good mornings,
              <br />
              <span>made accountable.</span>
            </h1>
            <p>
              A simpler way for teachers to check in, stay on schedule, and keep
              every school day in sync.
            </p>
            <div className="story-stats">
              <div>
                <strong>One tap</strong>
                <span>to check in</span>
              </div>
              <i />
              <div>
                <strong>Live location</strong>
                <span>when you submit</span>
              </div>
            </div>
          </div>
          <div className="story-note">
            <ShieldCheck size={17} />
            <span>
              Your location is only requested when you submit attendance. Never
              tracked in the background.
            </span>
          </div>
          <div className="story-footer">
            Made for the people who make school.
          </div>
        </section>
        <section className="auth-panel">
          <div className="auth-top">
            <span>Teacher portal</span>
            <span className="secure-label">
              <span /> Secure sign in
            </span>
          </div>
          <div className="auth-form-wrap">
            <div className="mobile-brand brand">
              <div className="brand-mark">
                <GraduationCap size={22} />
              </div>
              <span>
                rollcall<span className="brand-dot">.</span>
              </span>
            </div>
            <div className="form-heading">
              <p className="eyebrow">WELCOME TO ROLLCALL</p>
              <h2>
                {authMode === "login" ? "Welcome back" : "Create your account"}
              </h2>
              <p>
                {authMode === "login"
                  ? "Sign in to record your attendance."
                  : "Get your teacher account set up."}
              </p>
            </div>
            {!supabase && (
              <div className="config-note">
                <div className="config-icon">
                  <ShieldCheck size={18} />
                </div>
                <div>
                  <strong>Connect your school workspace</strong>
                  <span>
                    Add your Supabase project keys to the local environment to
                    enable sign in and attendance.
                  </span>
                </div>
              </div>
            )}
            {notice && (
              <div className={`notice ${notice.type}`} role="status">
                {notice.text}
              </div>
            )}
            <form className="auth-form" onSubmit={handleAuth}>
              {authMode === "signup" && (
                <label>
                  Full name
                  <input
                    autoComplete="name"
                    value={fullName}
                    onChange={(event) => setFullName(event.target.value)}
                    placeholder="e.g. Alex Morgan"
                    required
                  />
                </label>
              )}
              <label>
                Email address
                <input
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@school.edu"
                  required
                />
              </label>
              <label>
                Password
                <input
                  type="password"
                  autoComplete={
                    authMode === "login" ? "current-password" : "new-password"
                  }
                  minLength={8}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="At least 8 characters"
                  required
                />
              </label>
              <button
                className="primary-button auth-submit"
                type="submit"
                disabled={!supabase || authBusy}
              >
                {authBusy && <LoaderCircle size={17} className="spin" />}
                {authMode === "login" ? "Sign in" : "Create account"}
                <ArrowUpRight size={17} />
              </button>
            </form>
            <div className="auth-switch">
              {authMode === "login"
                ? "New to Rollcall?"
                : "Already have an account?"}{" "}
              <button
                onClick={() => {
                  setAuthMode(authMode === "login" ? "signup" : "login");
                  setNotice(null);
                }}
              >
                {authMode === "login" ? "Create account" : "Sign in"}
              </button>
            </div>
            {!supabase && (
              <button
                className="preview-button"
                onClick={() => {
                  setDemoMode(true);
                  setNotice(null);
                }}
              >
                Preview the dashboard <ChevronRight size={16} />
              </button>
            )}
            <p className="privacy-foot">
              <ShieldCheck size={14} /> Your location is only used to verify a
              check-in.
            </p>
          </div>
          <div className="auth-bottom">
            <span>© {new Date().getFullYear()} Rollcall</span>
            <span>
              <span className="status-dot" /> Privacy-first workspace
            </span>
          </div>
        </section>
      </main>
    );
  }

  const latest = visibleRecords[0];
  const checkedIn = demoMode || Boolean(todayRecord);
  const checkedOut = Boolean(todayRecord?.checkout_at);
  const checkedInAt = demoMode
    ? visibleRecords[0]?.recorded_at
    : todayRecord?.recorded_at;

  return (
    <div className="dashboard-shell">
      <aside className="sidebar">
        <a className="brand" href="#today">
          <div className="brand-mark">
            <GraduationCap size={22} />
          </div>
          <span>
            rollcall<span className="brand-dot">.</span>
          </span>
        </a>
        <div className="school-switcher">
          <div className="school-avatar">
            <BookOpenCheck size={18} />
          </div>
          <div>
            <strong>{displayedSchoolName}</strong>
            <span>Teacher workspace</span>
          </div>
          <ChevronRight size={15} />
        </div>
        <div className="nav-caption">WORKSPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          <button
            className={activeTab === "today" ? "active" : ""}
            onClick={() => setActiveTab("today")}
          >
            <CalendarDays size={18} />
            Today <span className="nav-current" />
          </button>
          <button
            className={activeTab === "history" ? "active" : ""}
            onClick={() => setActiveTab("history")}
          >
            <History size={18} />
            Attendance history
          </button>
          {userRole === "admin" && (
            <button
              className={activeTab === "school" ? "active" : ""}
              onClick={() => setActiveTab("school")}
            >
              <UsersRound size={18} />
              School overview
            </button>
          )}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-help">
            <div className="help-icon">
              <ShieldCheck size={17} />
            </div>
            <strong>Privacy first</strong>
            <p>Location is only collected when you choose to check in.</p>
          </div>
          <button className="profile-row" onClick={signOut}>
            <div className="profile-avatar">{name.charAt(0).toUpperCase()}</div>
            <div className="profile-copy">
              <strong>{name}</strong>
              <span>{user?.email || "Preview account"}</span>
            </div>
            <LogOut size={17} />
          </button>
        </div>
      </aside>

      <main className="dashboard-main">
        <header className="topbar">
          <div className="breadcrumb">
            Workspace <ChevronRight size={14} />{" "}
            <span>
              {activeTab === "today"
                ? "Today"
                : activeTab === "history"
                  ? "Attendance history"
                  : "School overview"}
            </span>
          </div>
          <div className="topbar-right">
            <span className="today-date">
              <CalendarDays size={15} />
              {new Intl.DateTimeFormat(undefined, {
                weekday: "long",
                month: "long",
                day: "numeric",
              }).format(new Date())}
            </span>
            <button className="top-avatar" title="Sign out" onClick={signOut}>
              {name.charAt(0).toUpperCase()}
            </button>
          </div>
        </header>
        {demoMode && (
          <div className="demo-banner">
            <Sparkles size={16} />
            <span>
              <strong>Preview mode</strong> — sample details only; no attendance
              is being saved.
            </span>
            <button onClick={() => setDemoMode(false)}>Exit preview</button>
          </div>
        )}
        <div className="page-content">
          {activeTab === "today" ? (
            <>
              <div className="welcome-row">
                <div>
                  <p className="eyebrow">YOUR TEACHER WORKSPACE</p>
                  <h1>
                    Good morning, {name.split(" ")[0]}{" "}
                    <span className="wave">✳</span>
                  </h1>
                  <p className="welcome-sub">
                    One little check-in. One smoother school day.
                  </p>
                </div>
                <div className="week-pill">
                  <span className="week-pill-icon">
                    <CalendarDays size={16} />
                  </span>
                  <span>
                    <strong>
                      {new Intl.DateTimeFormat(undefined, {
                        month: "short",
                        day: "numeric",
                      }).format(new Date())}
                    </strong>
                    <small>School day</small>
                  </span>
                </div>
              </div>
              {notice && (
                <div
                  className={`notice dashboard-notice ${notice.type}`}
                  role="status"
                >
                  {notice.type === "success" ? (
                    <CheckCircle2 size={17} />
                  ) : (
                    <XCircle size={17} />
                  )}
                  {notice.text}
                  <button onClick={() => setNotice(null)} aria-label="Dismiss">
                    <XCircle size={16} />
                  </button>
                </div>
              )}
              <div className="overview-grid">
                <section className="checkin-card">
                  <div className="card-topline">
                    <span className="card-kicker">
                      <span
                        className={`status-pulse ${checkedIn ? "done" : ""}`}
                      />
                      TODAY'S ATTENDANCE
                    </span>
                    <span className="date-chip">
                      {new Intl.DateTimeFormat(undefined, {
                        month: "short",
                        day: "numeric",
                      }).format(new Date())}
                    </span>
                  </div>
                  {checkedIn ? (
                    <div className="checked-in-content">
                      <div className="checkin-icon complete">
                        <Check size={25} />
                      </div>
                      <h2>
                        {checkedOut
                          ? "You're checked out."
                          : "You're checked in."}
                      </h2>
                      <p>
                        {checkedOut
                          ? "Your school day attendance is complete."
                          : "Have a great day with your students."}
                      </p>
                      <div className="checkin-details">
                        <div>
                          <Clock3 size={16} />
                          <span>
                            Check-in at{" "}
                            <strong>
                              {checkedInAt ? formatTime(checkedInAt) : "—"}
                            </strong>
                          </span>
                        </div>
                        <div>
                          <Navigation size={16} />
                          <span>
                            Check-in location:{" "}
                            {latest ? formatDistance(latest.distance_m) : "—"}{" "}
                            from school{" "}
                            <small>
                              ·{" "}
                              {latest?.within_school
                                ? "On premises"
                                : "Outside school radius"}
                            </small>
                          </span>
                        </div>
                        {checkedOut && todayRecord?.checkout_at && (
                          <>
                            <div>
                              <Clock3 size={16} />
                              <span>
                                Checked out at{" "}
                                <strong>
                                  {formatTime(todayRecord.checkout_at)}
                                </strong>
                              </span>
                            </div>
                            <div>
                              <MapPin size={16} />
                              <span>
                                Checkout location:{" "}
                                {formatDistance(
                                  todayRecord.checkout_distance_m ?? null,
                                )}{" "}
                                from school{" "}
                                <small>
                                  ·{" "}
                                  {todayRecord.checkout_within_school
                                    ? "On premises"
                                    : "Outside school radius"}
                                </small>
                              </span>
                            </div>
                          </>
                        )}
                      </div>
                      {!checkedOut && !demoMode && todayRecord && (
                        <button
                          className="primary-button checkout-button"
                          onClick={submitCheckout}
                          disabled={checkoutBusy}
                        >
                          {checkoutBusy ? (
                            <>
                              <LoaderCircle size={17} className="spin" />{" "}
                              Getting checkout location…
                            </>
                          ) : (
                            <>
                              <MapPin size={17} /> Check out for today{" "}
                              <ArrowUpRight size={16} />
                            </>
                          )}
                        </button>
                      )}
                      {!checkedOut && !demoMode && (
                        <div className="location-consent">
                          <ShieldCheck size={14} />
                          Checkout captures your location once, when you submit.
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="checkin-content">
                      <div className="checkin-icon">
                        <MapPin size={24} />
                      </div>
                      <h2>Ready to check in?</h2>
                      <p>Confirm you're here and start your school day.</p>
                      <button
                        className="primary-button checkin-button"
                        onClick={submitAttendance}
                        disabled={attendanceBusy || demoMode}
                      >
                        {attendanceBusy ? (
                          <>
                            <LoaderCircle size={18} className="spin" /> Finding
                            your location…
                          </>
                        ) : (
                          <>
                            <MapPin size={18} /> Check in for today{" "}
                            <ArrowUpRight size={16} />
                          </>
                        )}
                      </button>
                      <div className="location-consent">
                        <ShieldCheck size={14} />
                        Your location is only accessed once, when you check in.
                      </div>
                    </div>
                  )}
                  <div className="card-bottom">
                    <span>
                      <span className="status-dot" /> Location captured on
                      check-in
                    </span>
                    <span>
                      Secure &amp; private <ShieldCheck size={14} />
                    </span>
                  </div>
                </section>
                <section className="distance-card">
                  <div className="distance-top">
                    <div>
                      <p className="card-kicker">YOUR LATEST CHECK-IN</p>
                      <h3>Distance from school</h3>
                    </div>
                    <div className="distance-icon">
                      <Navigation size={18} />
                    </div>
                  </div>
                  <div className="distance-value">
                    {latest ? formatDistance(latest.distance_m) : "—"}
                    <span>away</span>
                  </div>
                  <div className="distance-bar">
                    <span
                      style={{
                        width: latest?.within_school
                          ? "24%"
                          : latest
                            ? "82%"
                            : "0%",
                      }}
                    />
                  </div>
                  <div className="distance-foot">
                    <span>
                      {latest?.within_school ? (
                        <>
                          <CheckCircle2 size={14} /> Within school radius
                        </>
                      ) : latest ? (
                        <>
                          <MapPin size={14} /> Outside school radius
                        </>
                      ) : (
                        "No check-in yet"
                      )}
                    </span>
                    <span>
                      {school
                        ? `${school.allowed_radius_m} m radius`
                        : "School radius"}
                    </span>
                  </div>
                  <div className="distance-school">
                    <div className="school-pin">
                      <MapPin size={15} />
                    </div>
                    <div>
                      <strong>{displayedSchoolName}</strong>
                      <span>School location</span>
                    </div>
                    <div className="school-status">
                      <span /> Active
                    </div>
                  </div>
                </section>
              </div>
              <section className="activity-card">
                <div className="section-heading">
                  <div>
                    <p className="card-kicker">YOUR WEEK AT A GLANCE</p>
                    <h2>Recent activity</h2>
                  </div>
                  <button
                    className="text-button"
                    onClick={() => setActiveTab("history")}
                  >
                    View history <ArrowUpRight size={15} />
                  </button>
                </div>
                {dataLoading && !records.length && !demoMode ? (
                  <div className="empty-activity">
                    <LoaderCircle className="spin" size={19} /> Loading
                    attendance…
                  </div>
                ) : visibleRecords.length ? (
                  <div className="activity-list">
                    {visibleRecords.slice(0, 3).map((record) => (
                      <div className="activity-row" key={record.id}>
                        <div
                          className={`activity-day-icon ${isToday(record.recorded_at) ? "current" : ""}`}
                        >
                          <CalendarDays size={17} />
                        </div>
                        <div className="activity-date">
                          <strong>
                            {isToday(record.recorded_at)
                              ? "Today"
                              : formatDate(record.recorded_at)}
                          </strong>
                          <span>{formatDate(record.recorded_at)}</span>
                        </div>
                        <div className="activity-time">
                          <span>
                            <Clock3 size={15} />
                            In {formatTime(record.recorded_at)}
                          </span>
                          {record.checkout_at && (
                            <span className="checkout-summary">
                              Out {formatTime(record.checkout_at)}
                            </span>
                          )}
                        </div>
                        <div className="activity-distance">
                          <span>
                            <MapPin size={15} />
                            In {formatDistance(record.distance_m)}
                          </span>
                          {record.checkout_at && (
                            <span className="checkout-summary">
                              Out{" "}
                              {formatDistance(
                                record.checkout_distance_m ?? null,
                              )}
                            </span>
                          )}
                        </div>
                        <span
                          className={`attendance-badge ${record.within_school ? "present" : "outside"}`}
                        >
                          <span />
                          {record.within_school
                            ? "On premises"
                            : "Outside radius"}
                        </span>
                        <ChevronRight className="activity-chevron" size={17} />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="empty-activity">
                    <div className="empty-icon">
                      <CalendarDays size={19} />
                    </div>
                    <span>Your attendance check-ins will appear here.</span>
                  </div>
                )}
              </section>
              <div className="privacy-banner">
                <div className="privacy-badge">
                  <ShieldCheck size={19} />
                </div>
                <div>
                  <strong>Your privacy matters</strong>
                  <p>
                    We only access your location when you tap check in, and use
                    it just to confirm your distance from school.
                  </p>
                </div>
                <ChevronRight size={17} />
              </div>
            </>
          ) : activeTab === "history" ? (
            <>
              <div className="welcome-row history-title">
                <div>
                  <p className="eyebrow">YOUR RECORD</p>
                  <h1>Attendance history</h1>
                  <p className="welcome-sub">
                    A clear view of your recent school-day check-ins.
                  </p>
                </div>
                <div className="history-stat">
                  <UsersRound size={17} />
                  <span>
                    <strong>{visibleRecords.length}</strong>
                    <small>recent check-ins</small>
                  </span>
                </div>
              </div>
              <section className="activity-card history-card">
                <div className="section-heading">
                  <div>
                    <p className="card-kicker">LATEST FIRST</p>
                    <h2>Check-ins</h2>
                  </div>
                  <span className="history-count">
                    {visibleRecords.length} records
                  </span>
                </div>
                {dataLoading && !records.length && !demoMode ? (
                  <div className="empty-activity">
                    <LoaderCircle className="spin" size={19} /> Loading
                    attendance…
                  </div>
                ) : visibleRecords.length ? (
                  <div className="activity-list">
                    {visibleRecords.map((record) => (
                      <div className="activity-row" key={record.id}>
                        <div
                          className={`activity-day-icon ${isToday(record.recorded_at) ? "current" : ""}`}
                        >
                          <CalendarDays size={17} />
                        </div>
                        <div className="activity-date">
                          <strong>
                            {isToday(record.recorded_at)
                              ? "Today"
                              : formatDate(record.recorded_at)}
                          </strong>
                          <span>{formatDate(record.recorded_at)}</span>
                        </div>
                        <div className="activity-time">
                          <span>
                            <Clock3 size={15} />
                            In {formatTime(record.recorded_at)}
                          </span>
                          {record.checkout_at && (
                            <span className="checkout-summary">
                              Out {formatTime(record.checkout_at)}
                            </span>
                          )}
                        </div>
                        <div className="activity-distance">
                          <span>
                            <MapPin size={15} />
                            In {formatDistance(record.distance_m)}
                          </span>
                          {record.checkout_at && (
                            <span className="checkout-summary">
                              Out{" "}
                              {formatDistance(
                                record.checkout_distance_m ?? null,
                              )}
                            </span>
                          )}
                        </div>
                        <span
                          className={`attendance-badge ${record.within_school ? "present" : "outside"}`}
                        >
                          <span />
                          {record.within_school
                            ? "On premises"
                            : "Outside radius"}
                        </span>
                        <ChevronRight className="activity-chevron" size={17} />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="empty-activity">
                    <div className="empty-icon">
                      <CalendarDays size={19} />
                    </div>
                    <span>
                      No attendance records yet. Your first check-in will show
                      up here.
                    </span>
                  </div>
                )}
              </section>
              <div className="privacy-banner">
                <div className="privacy-badge">
                  <ShieldCheck size={19} />
                </div>
                <div>
                  <strong>Location, only when needed</strong>
                  <p>
                    Each record includes a one-time location reading captured
                    when you submit attendance.
                  </p>
                </div>
                <ChevronRight size={17} />
              </div>
            </>
          ) : userRole === "admin" ? (
            <SchoolOverview
              records={schoolRecords}
              loading={dataLoading}
              schoolName={displayedSchoolName}
            />
          ) : null}
          <footer className="dashboard-footer">
            <span>
              © {new Date().getFullYear()} Rollcall <i /> Made for school days
            </span>
            <span>
              <ShieldCheck size={14} /> Your data stays yours
            </span>
          </footer>
        </div>
        <nav className="mobile-nav" aria-label="Mobile navigation">
          <button
            className={activeTab === "today" ? "active" : ""}
            onClick={() => setActiveTab("today")}
          >
            <CalendarDays size={19} />
            <span>Today</span>
          </button>
          <button
            className={activeTab === "history" ? "active" : ""}
            onClick={() => setActiveTab("history")}
          >
            <History size={19} />
            <span>History</span>
          </button>
          {userRole === "admin" && (
            <button
              className={activeTab === "school" ? "active" : ""}
              onClick={() => setActiveTab("school")}
            >
              <UsersRound size={19} />
              <span>School</span>
            </button>
          )}
          <button onClick={signOut}>
            <LogOut size={19} />
            <span>Sign out</span>
          </button>
        </nav>
      </main>
    </div>
  );
}

type SchoolOverviewProps = {
  records: Attendance[];
  loading: boolean;
  schoolName: string;
};

function SchoolOverview({ records, loading, schoolName }: SchoolOverviewProps) {
  const [search, setSearch] = useState("");
  const todayRecords = records.filter((record) => isToday(record.recorded_at));
  const checkedInCount = new Set(
    todayRecords.map((record) => record.teacher_id),
  ).size;
  const onPremisesCount = todayRecords.filter(
    (record) => record.within_school,
  ).length;
  const outsideCount = todayRecords.filter(
    (record) => record.within_school === false,
  ).length;
  const filteredRecords = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) return records;
    return records.filter((record) =>
      (record.teacher_name ?? "").toLocaleLowerCase().includes(query),
    );
  }, [records, search]);

  return (
    <div className="school-overview">
      <div className="welcome-row history-title">
        <div>
          <p className="eyebrow">SCHOOL ADMINISTRATION</p>
          <h1>School attendance</h1>
          <p className="welcome-sub">
            A consolidated view of teacher check-ins at {schoolName}.
          </p>
        </div>
        <div className="week-pill">
          <span className="week-pill-icon">
            <CalendarDays size={16} />
          </span>
          <span>
            <strong>
              {new Intl.DateTimeFormat(undefined, {
                month: "short",
                day: "numeric",
              }).format(new Date())}
            </strong>
            <small>Today</small>
          </span>
        </div>
      </div>

      <div className="admin-metrics">
        <section className="admin-metric-card">
          <div className="admin-metric-icon">
            <UsersRound size={18} />
          </div>
          <div>
            <span>Teachers checked in</span>
            <strong>{checkedInCount}</strong>
            <small>unique teachers today</small>
          </div>
        </section>
        <section className="admin-metric-card">
          <div className="admin-metric-icon on-site">
            <CheckCircle2 size={18} />
          </div>
          <div>
            <span>Within school radius</span>
            <strong>{onPremisesCount}</strong>
            <small>check-ins today</small>
          </div>
        </section>
        <section className="admin-metric-card">
          <div className="admin-metric-icon outside">
            <MapPin size={18} />
          </div>
          <div>
            <span>Outside radius</span>
            <strong>{outsideCount}</strong>
            <small>check-ins today</small>
          </div>
        </section>
      </div>

      <section className="activity-card admin-report">
        <div className="section-heading admin-report-heading">
          <div>
            <p className="card-kicker">LATEST FIRST · UP TO 200 RECORDS</p>
            <h2>Teacher check-ins</h2>
          </div>
          <label className="admin-search">
            <Search size={15} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search teachers"
              aria-label="Search teachers"
            />
          </label>
        </div>
        {loading ? (
          <div className="empty-activity">
            <LoaderCircle className="spin" size={19} /> Loading school
            attendance…
          </div>
        ) : filteredRecords.length ? (
          <div
            className="admin-table"
            role="table"
            aria-label="School attendance records"
          >
            <div className="admin-table-head" role="row">
              <span role="columnheader">Teacher / check-in</span>
              <span role="columnheader">In / out distance</span>
              <span role="columnheader">In / out status</span>
            </div>
            {filteredRecords.map((record) => (
              <div className="admin-attendance-row" role="row" key={record.id}>
                <div className="admin-teacher-cell" role="cell">
                  <span className="admin-teacher-avatar">
                    {(record.teacher_name || "T").charAt(0).toUpperCase()}
                  </span>
                  <span>
                    <strong>{record.teacher_name || "Teacher"}</strong>
                    <small>
                      {formatDate(record.recorded_at)} · In{" "}
                      {formatTime(record.recorded_at)} · Out{" "}
                      {record.checkout_at
                        ? formatTime(record.checkout_at)
                        : "pending"}
                    </small>
                  </span>
                </div>
                <div className="admin-distance-cell" role="cell">
                  <span>
                    <MapPin size={14} />
                    In {formatDistance(record.distance_m)}
                  </span>
                  <span className="checkout-summary">
                    Out {formatDistance(record.checkout_distance_m ?? null)}
                  </span>
                </div>
                <div className="admin-status-list" role="cell">
                  <span
                    className={`attendance-badge ${record.within_school ? "present" : "outside"}`}
                  >
                    <span />
                    {record.within_school
                      ? "On premises"
                      : record.within_school === false
                        ? "Outside radius"
                        : "Not calculated"}
                  </span>
                  <span
                    className={`attendance-badge ${record.checkout_within_school ? "present" : record.checkout_within_school === false ? "outside" : "pending"}`}
                  >
                    <span />
                    {record.checkout_within_school
                      ? "Out: on premises"
                      : record.checkout_within_school === false
                        ? "Out: outside radius"
                        : "Awaiting checkout"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="empty-activity">
            <div className="empty-icon">
              <CalendarDays size={19} />
            </div>
            <span>
              {search
                ? "No teachers match that search."
                : "No attendance check-ins have been submitted yet."}
            </span>
          </div>
        )}
        <p className="admin-privacy-note">
          <ShieldCheck size={14} />
          This admin report shows check-in and checkout times, distances and
          radius statuses. Exact coordinates are not displayed.
        </p>
      </section>
    </div>
  );
}

export default App;
