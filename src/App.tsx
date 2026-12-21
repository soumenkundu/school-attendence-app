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
import { clearSupabaseLocalSession, supabase } from "./lib/supabase";
import "./App.css";

type Attendance = {
  id: string;
  recorded_at: string;
  latitude: number;
  longitude: number;
  accuracy_m: number | null;
  distance_m: number | null;
  within_school: boolean | null;
  school_id?: string;
  school_name?: string;
  checkout_at?: string | null;
  checkout_latitude?: number | null;
  checkout_longitude?: number | null;
  checkout_accuracy_m?: number | null;
  checkout_distance_m?: number | null;
  checkout_within_school?: boolean | null;
  teacher_id?: string;
  teacher_name?: string;
};

type SchoolSettings = {
  id: string;
  name: string;
  allowed_radius_m: number;
  active?: boolean;
};
type SchoolOption = Pick<SchoolSettings, "id" | "name">;
type ApprovalStatus = "pending" | "approved" | "rejected" | "error";
type ApprovalRequest = {
  id: string;
  full_name: string;
  email: string;
  school_id: string;
};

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

function localDateKey(value: string) {
  const date = new Date(value);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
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
  const [approvalStatus, setApprovalStatus] = useState<ApprovalStatus | null>(
    null,
  );
  const [approvalLoading, setApprovalLoading] = useState(Boolean(supabase));
  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [activeTab, setActiveTab] = useState<"today" | "history" | "school">(
    "today",
  );
  const [userRole, setUserRole] = useState<"teacher" | "admin">("teacher");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [signupSchools, setSignupSchools] = useState<SchoolOption[]>([]);
  const [selectedSchoolId, setSelectedSchoolId] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [attendanceBusy, setAttendanceBusy] = useState(false);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [notice, setNotice] = useState<{
    type: "success" | "error" | "info";
    text: string;
  } | null>(null);
  const [records, setRecords] = useState<Attendance[]>([]);
  const [schoolRecords, setSchoolRecords] = useState<Attendance[]>([]);
  const [schools, setSchools] = useState<SchoolSettings[]>([]);
  const [schoolBusy, setSchoolBusy] = useState(false);
  const [approvalRequests, setApprovalRequests] = useState<ApprovalRequest[]>(
    [],
  );
  const [approvalBusyId, setApprovalBusyId] = useState<string | null>(null);
  const [school, setSchool] = useState<SchoolSettings | null>(null);
  const [dataLoading, setDataLoading] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    supabase
      .from("schools")
      .select("id, name")
      .eq("active", true)
      .order("name")
      .then(({ data, error }) => {
        if (error) setNotice({ type: "error", text: error.message });
        else setSignupSchools((data ?? []) as SchoolOption[]);
      });
  }, []);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (active) {
        setUser(data.session?.user ?? null);
        setApprovalStatus(null);
        setApprovalLoading(Boolean(data.session));
        setAuthLoading(false);
      }
    });
    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setUser(session?.user ?? null);
        setApprovalStatus(null);
        setApprovalLoading(Boolean(session));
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
    setApprovalLoading(true);
    const profileResult = await supabase
      .from("profiles")
      .select("role, school_id, approval_status")
      .eq("id", user.id)
      .maybeSingle();
    if (profileResult.error || !profileResult.data) {
      setApprovalStatus("error");
      setNotice({
        type: "error",
        text:
          profileResult.error?.message ??
          "Your account profile could not be found. Contact an administrator.",
      });
      setApprovalLoading(false);
      setDataLoading(false);
      return;
    }
    const status = profileResult.data.approval_status;
    if (status !== "approved") {
      setApprovalStatus(
        status === "pending" || status === "rejected" ? status : "error",
      );
      setUserRole("teacher");
      setRecords([]);
      setSchoolRecords([]);
      setSchools([]);
      setApprovalRequests([]);
      setSchool(null);
      setApprovalLoading(false);
      setDataLoading(false);
      return;
    }
    setApprovalStatus("approved");
    setApprovalLoading(false);
    const nextRole = profileResult.data?.role === "admin" ? "admin" : "teacher";
    const memberSchoolId = profileResult.data?.school_id as string | null;
    setUserRole(nextRole);
    const schoolResult = memberSchoolId
      ? await supabase
          .from("schools")
          .select("id, name, allowed_radius_m, active")
          .eq("id", memberSchoolId)
          .maybeSingle()
      : { data: null, error: null };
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
      const [allAttendanceResult, teachersResult, schoolsResult] =
        await Promise.all([
          supabase
            .from("attendance_records")
            .select(
              "id, teacher_id, school_id, recorded_at, distance_m, within_school, checkout_at, checkout_distance_m, checkout_within_school",
            )
            .order("recorded_at", { ascending: false })
            .limit(200),
          supabase
            .from("profiles")
            .select("id, full_name, email, role, approval_status, school_id"),
          supabase
            .from("schools")
            .select("id, name, allowed_radius_m, active")
            .order("name"),
        ]);
      if (allAttendanceResult.error) {
        setNotice({ type: "error", text: allAttendanceResult.error.message });
        setSchoolRecords([]);
      } else if (teachersResult.error) {
        setNotice({ type: "error", text: teachersResult.error.message });
        setSchoolRecords([]);
      } else if (schoolsResult.error) {
        setNotice({ type: "error", text: schoolsResult.error.message });
        setSchoolRecords([]);
      } else {
        const teacherNames = new Map(
          (teachersResult.data ?? []).map((teacher) => [
            teacher.id,
            teacher.full_name,
          ]),
        );
        const schoolNames = new Map(
          (schoolsResult.data ?? []).map((item) => [item.id, item.name]),
        );
        setSchools((schoolsResult.data ?? []) as SchoolSettings[]);
        setApprovalRequests(
          (teachersResult.data ?? []).filter(
            (profile) =>
              profile.role === "teacher" &&
              profile.approval_status === "pending",
          ) as ApprovalRequest[],
        );
        setSchoolRecords(
          (allAttendanceResult.data ?? []).map((record) => ({
            ...record,
            teacher_name:
              teacherNames.get(record.teacher_id) ||
              `Teacher ${record.teacher_id.slice(0, 8)}`,
            school_name: schoolNames.get(record.school_id) ?? "Unknown school",
          })) as Attendance[],
        );
      }
    } else {
      setSchoolRecords([]);
      setSchools([]);
      setApprovalRequests([]);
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
  const displayedSchoolName = school?.name || "Your school";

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
            options: {
              data: { full_name: fullName.trim(), school_id: selectedSchoolId },
            },
          })
        : await supabase.auth.signInWithPassword({ email, password });
    setAuthBusy(false);
    if (result.error) {
      setNotice({ type: "error", text: result.error.message });
      return;
    }
    if (authMode === "signup") {
      setNotice({
        type: result.data.session ? "success" : "info",
        text: result.data.session
          ? "Registration submitted. An administrator must approve your account before you can access attendance."
          : "Registration created, but email confirmation is still enabled in Supabase. Turn off Confirm email in Authentication settings to use administrator approval instead.",
      });
    }
  }

  async function createSchool(input: {
    name: string;
    latitude: number;
    longitude: number;
    allowed_radius_m: number;
  }) {
    if (!supabase || userRole !== "admin") return false;
    setSchoolBusy(true);
    const { data, error } = await supabase
      .from("schools")
      .insert(input)
      .select("id, name, allowed_radius_m, active")
      .single();
    setSchoolBusy(false);
    if (error) {
      setNotice({ type: "error", text: error.message });
      return false;
    }
    setSignupSchools((current) => [
      ...current,
      { id: data.id, name: data.name },
    ]);
    setNotice({
      type: "success",
      text: `${data.name} has been added. Teachers can now select it when signing up.`,
    });
    await loadDashboardData();
    return true;
  }

  async function setTeacherApproval(
    teacherId: string,
    approval: "approved" | "rejected",
  ) {
    if (!supabase || userRole !== "admin") return;
    setApprovalBusyId(teacherId);
    const { error } = await supabase.rpc("set_teacher_approval", {
      target_user_id: teacherId,
      requested_status: approval,
    });
    setApprovalBusyId(null);
    if (error) {
      setNotice({ type: "error", text: error.message });
      return;
    }
    setNotice({
      type: "success",
      text:
        approval === "approved"
          ? "Teacher account approved. They can now access attendance."
          : "Teacher registration declined.",
    });
    await loadDashboardData();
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
    let signOutError: { code?: string } | null = null;
    if (supabase) {
      try {
        const { error } = await supabase.auth.signOut({ scope: "local" });
        signOutError = error;
      } catch {
        signOutError = { code: "sign_out_failed" };
      }
    }
    if (signOutError) {
      clearSupabaseLocalSession();
      setUser(null);
      if (signOutError.code !== "session_not_found") {
        setNotice({
          type: "info",
          text: "Signed out on this device, but the server could not revoke the session.",
        });
      }
    }
    setRecords([]);
    setSchoolRecords([]);
    setSchool(null);
    setApprovalStatus(null);
    setApprovalRequests([]);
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
                  : "Submit your teacher registration for administrator approval."}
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
                <>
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
                  <label>
                    School
                    <select
                      value={selectedSchoolId}
                      onChange={(event) =>
                        setSelectedSchoolId(event.target.value)
                      }
                      required
                    >
                      <option value="" disabled>
                        {signupSchools.length
                          ? "Choose your school"
                          : "No schools available yet"}
                      </option>
                      {signupSchools.map((schoolOption) => (
                        <option key={schoolOption.id} value={schoolOption.id}>
                          {schoolOption.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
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
                disabled={
                  !supabase ||
                  authBusy ||
                  (authMode === "signup" &&
                    (!selectedSchoolId || signupSchools.length === 0))
                }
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

  if (user && approvalStatus !== "approved") {
    const approvalTitle =
      approvalStatus === "rejected"
        ? "Registration not approved"
        : approvalStatus === "error"
          ? "Approval status unavailable"
          : approvalStatus === "pending"
            ? "Account awaiting approval"
            : "Checking account approval";
    const approvalMessage =
      approvalStatus === "rejected"
        ? "Your registration was declined. Contact your school administrator if you believe this is a mistake."
        : approvalStatus === "error"
          ? (notice?.text ??
            "We could not verify your account status. Please try again or contact an administrator.")
          : "Your registration has been received. You can access attendance after a school administrator approves your account.";

    return (
      <main className="approval-gate">
        <section className="approval-gate-card">
          <div className="brand">
            <div className="brand-mark">
              <GraduationCap size={22} />
            </div>
            <span>
              rollcall<span className="brand-dot">.</span>
            </span>
          </div>
          <div
            className={`approval-gate-icon ${approvalStatus === "error" ? "error" : ""}`}
          >
            {approvalStatus === "error" ? (
              <XCircle size={25} />
            ) : (
              <ShieldCheck size={25} />
            )}
          </div>
          <p className="eyebrow">TEACHER ACCOUNT</p>
          <h1>{approvalTitle}</h1>
          <p className="approval-gate-copy">{approvalMessage}</p>
          {user.email && (
            <span className="approval-gate-email">{user.email}</span>
          )}
          <div className="approval-gate-actions">
            <button
              className="primary-button"
              type="button"
              onClick={() => void loadDashboardData()}
              disabled={approvalLoading}
            >
              {approvalLoading && <LoaderCircle size={17} className="spin" />}
              {approvalLoading ? "Checking…" : "Check approval status"}
            </button>
            <button
              className="approval-signout"
              type="button"
              onClick={signOut}
            >
              Sign out
            </button>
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
            <span>
              {userRole === "admin"
                ? "School administrator"
                : "Teacher workspace"}
            </span>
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
          <div className="mobile-app-brand">
            <div className="brand-mark">
              <GraduationCap size={20} />
            </div>
            <span>
              <strong>Rollcall</strong>
              <small>{displayedSchoolName}</small>
            </span>
          </div>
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
              schools={schools}
              creatingSchool={schoolBusy}
              approvalRequests={approvalRequests}
              approvalBusyId={approvalBusyId}
              onCreateSchool={createSchool}
              onSetTeacherApproval={setTeacherApproval}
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
  schools: SchoolSettings[];
  creatingSchool: boolean;
  approvalRequests: ApprovalRequest[];
  approvalBusyId: string | null;
  onCreateSchool: (school: {
    name: string;
    latitude: number;
    longitude: number;
    allowed_radius_m: number;
  }) => Promise<boolean>;
  onSetTeacherApproval: (
    teacherId: string,
    approval: "approved" | "rejected",
  ) => Promise<void>;
};

function SchoolOverview({
  records,
  loading,
  schools,
  creatingSchool,
  approvalRequests,
  approvalBusyId,
  onCreateSchool,
  onSetTeacherApproval,
}: SchoolOverviewProps) {
  const [search, setSearch] = useState("");
  const [schoolFilter, setSchoolFilter] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [newSchoolName, setNewSchoolName] = useState("");
  const [newSchoolLatitude, setNewSchoolLatitude] = useState("");
  const [newSchoolLongitude, setNewSchoolLongitude] = useState("");
  const [newSchoolRadius, setNewSchoolRadius] = useState("150");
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
    return records.filter((record) => {
      const recordDate = localDateKey(record.recorded_at);
      return (
        (!query ||
          (record.teacher_name ?? "").toLocaleLowerCase().includes(query)) &&
        (!schoolFilter || record.school_id === schoolFilter) &&
        (!startDate || recordDate >= startDate) &&
        (!endDate || recordDate <= endDate)
      );
    });
  }, [records, search, schoolFilter, startDate, endDate]);

  function clearReportFilters() {
    setSearch("");
    setSchoolFilter("");
    setStartDate("");
    setEndDate("");
  }

  async function handleAddSchool(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const added = await onCreateSchool({
      name: newSchoolName.trim(),
      latitude: Number(newSchoolLatitude),
      longitude: Number(newSchoolLongitude),
      allowed_radius_m: Number(newSchoolRadius),
    });
    if (added) {
      setNewSchoolName("");
      setNewSchoolLatitude("");
      setNewSchoolLongitude("");
      setNewSchoolRadius("150");
    }
  }

  return (
    <div className="school-overview">
      <div className="welcome-row history-title">
        <div>
          <p className="eyebrow">SCHOOL ADMINISTRATION</p>
          <h1>School attendance</h1>
          <p className="welcome-sub">
            A consolidated view of teacher check-ins across your schools.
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

      <section className="activity-card approval-requests-card">
        <div className="section-heading">
          <div>
            <p className="card-kicker">ACCOUNT ACCESS</p>
            <h2>Teacher approval requests</h2>
          </div>
          <span className="history-count">
            {approvalRequests.length} awaiting review
          </span>
        </div>
        {approvalRequests.length ? (
          <div className="approval-request-list">
            {approvalRequests.map((request) => (
              <div className="approval-request-row" key={request.id}>
                <span className="admin-teacher-avatar">
                  {(request.full_name || request.email || "T")
                    .charAt(0)
                    .toUpperCase()}
                </span>
                <div className="approval-request-info">
                  <strong>{request.full_name || "Teacher"}</strong>
                  <span>
                    {request.email} ·{" "}
                    {schools.find((item) => item.id === request.school_id)
                      ?.name ?? "School unavailable"}
                  </span>
                </div>
                <div className="approval-request-actions">
                  <button
                    className="approval-action approve"
                    type="button"
                    disabled={approvalBusyId !== null}
                    onClick={() =>
                      void onSetTeacherApproval(request.id, "approved")
                    }
                  >
                    {approvalBusyId === request.id && (
                      <LoaderCircle size={14} className="spin" />
                    )}
                    Approve
                  </button>
                  <button
                    className="approval-action decline"
                    type="button"
                    disabled={approvalBusyId !== null}
                    onClick={() =>
                      void onSetTeacherApproval(request.id, "rejected")
                    }
                  >
                    Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="approval-empty-state">
            No teacher registrations are waiting for review.
          </p>
        )}
      </section>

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

      <section className="activity-card school-management-card">
        <div className="section-heading">
          <div>
            <p className="card-kicker">SCHOOL DIRECTORY</p>
            <h2>Manage schools</h2>
          </div>
          <span className="history-count">
            {schools.filter((item) => item.active).length} active
          </span>
        </div>
        <form className="school-create-form" onSubmit={handleAddSchool}>
          <label>
            School name
            <input
              value={newSchoolName}
              onChange={(event) => setNewSchoolName(event.target.value)}
              placeholder="e.g. Northside Academy"
              required
            />
          </label>
          <label>
            Latitude
            <input
              type="number"
              step="any"
              min="-90"
              max="90"
              value={newSchoolLatitude}
              onChange={(event) => setNewSchoolLatitude(event.target.value)}
              placeholder="Campus latitude"
              required
            />
          </label>
          <label>
            Longitude
            <input
              type="number"
              step="any"
              min="-180"
              max="180"
              value={newSchoolLongitude}
              onChange={(event) => setNewSchoolLongitude(event.target.value)}
              placeholder="Campus longitude"
              required
            />
          </label>
          <label>
            Allowed radius (m)
            <input
              type="number"
              min="1"
              step="1"
              value={newSchoolRadius}
              onChange={(event) => setNewSchoolRadius(event.target.value)}
              required
            />
          </label>
          <button
            className="primary-button school-create-button"
            type="submit"
            disabled={creatingSchool}
          >
            {creatingSchool ? (
              <>
                <LoaderCircle size={16} className="spin" /> Adding…
              </>
            ) : (
              "Add school"
            )}
          </button>
        </form>
        {schools.length > 0 && (
          <div className="school-directory-list">
            {schools.map((item) => (
              <div className="school-directory-row" key={item.id}>
                <span className="school-avatar">
                  <BookOpenCheck size={16} />
                </span>
                <strong>{item.name}</strong>
                <span>{item.allowed_radius_m} m radius</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="activity-card admin-report">
        <div className="section-heading admin-report-heading">
          <div>
            <p className="card-kicker">LATEST FIRST · UP TO 200 RECORDS</p>
            <h2>Teacher check-ins</h2>
          </div>
        </div>
        <div className="admin-report-filters">
          <label className="admin-search">
            <Search size={15} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search teacher names"
              aria-label="Search teacher names"
            />
          </label>
          <label className="admin-filter">
            School
            <select
              value={schoolFilter}
              onChange={(event) => setSchoolFilter(event.target.value)}
              aria-label="Filter by school"
            >
              <option value="">All schools</option>
              {schools.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                  {item.active ? "" : " (inactive)"}
                </option>
              ))}
            </select>
          </label>
          <label className="admin-filter">
            From
            <input
              type="date"
              value={startDate}
              max={endDate || undefined}
              onChange={(event) => setStartDate(event.target.value)}
              aria-label="Start date"
            />
          </label>
          <label className="admin-filter">
            To
            <input
              type="date"
              value={endDate}
              min={startDate || undefined}
              onChange={(event) => setEndDate(event.target.value)}
              aria-label="End date"
            />
          </label>
          <button
            className="admin-filter-clear"
            type="button"
            onClick={clearReportFilters}
            disabled={!search && !schoolFilter && !startDate && !endDate}
          >
            Clear filters
          </button>
          <span className="admin-filter-count" aria-live="polite">
            {filteredRecords.length} of {records.length} records
          </span>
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
                      {record.school_name} · {formatDate(record.recorded_at)} ·
                      In {formatTime(record.recorded_at)} · Out{" "}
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
              {search || schoolFilter || startDate || endDate
                ? "No records match these filters."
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
