import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './contexts/AuthContext';
import { UserRole } from './types';
import { sprintService } from './services/sprintService';
import ParticipantLayout from './components/ParticipantLayout';
import CoachLayout from './components/CoachLayout';
import { isChunkLoadError, triggerSingleChunkReload } from './components/ErrorBoundary';

function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>
): React.LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      const mod = await factory();
      if (!mod || !mod.default) {
        throw new Error('Failed to fetch dynamically imported module: missing default export');
      }
      return mod;
    } catch (err) {
      // Retry once before triggering a guarded reload on chunk mismatch
      try {
        await new Promise((r) => setTimeout(r, 350));
        const retryMod = await factory();
        if (!retryMod || !retryMod.default) {
          throw new Error('Failed to fetch dynamically imported module: missing default export');
        }
        return retryMod;
      } catch (retryErr) {
        if (isChunkLoadError(retryErr) || isChunkLoadError(err)) {
          triggerSingleChunkReload();
        }
        throw retryErr;
      }
    }
  });
}

// Lazy loaded page components for lightning fast initial page loads
const LoginPage = lazyWithRetry(() => import('./pages/Auth/LoginPage'));
const SignUpPage = lazyWithRetry(() => import('./pages/Auth/SignUpPage'));
const VerifyEmailPage = lazyWithRetry(() => import('./pages/Auth/VerifyEmailPage'));
const HomePage = lazyWithRetry(() => import('./pages/HomePage'));
const CreateSprint = lazyWithRetry(() => import('./pages/Coach/CreateSprint'));
const EditSprint = lazyWithRetry(() => import('./pages/Coach/EditSprint'));
const SprintLandingPage = lazyWithRetry(() => import('./pages/Participant/SprintLandingPage'));
const ChallengeActionSetup = lazyWithRetry(() => import('./pages/Participant/ChallengeActionSetup'));
const DiscoverSprints = lazyWithRetry(() => import('./pages/Participant/DiscoverSprints'));
const ParticipantDashboard = lazyWithRetry(() => import('./pages/Participant/ParticipantDashboard'));
const SprintView = lazyWithRetry(() => import('./pages/Participant/SprintView'));
const DaySuccessPage = lazyWithRetry(() => import('./pages/Participant/DaySuccessPage'));
const AdminDashboard = lazyWithRetry(() => import('./pages/Admin/AdminDashboard'));
const UserAnalyticsDetail = lazyWithRetry(() => import('./pages/Admin/UserAnalyticsDetail'));

const AdminCoachDetail = lazyWithRetry(() => import('./pages/Admin/AdminCoachDetail'));
const AdminUserDetail = lazyWithRetry(() => import('./pages/Admin/AdminUserDetail'));
const CreateTrack = lazyWithRetry(() => import('./pages/Admin/CreateTrack'));
const EditTrack = lazyWithRetry(() => import('./pages/Admin/EditTrack'));
const RoleSelectorPage = lazyWithRetry(() => import('./pages/Admin/RoleSelectorPage'));
const TrackDescriptionPage = lazyWithRetry(() => import('./pages/TrackDescriptionPage'));
const PublicDiscover = lazyWithRetry(() => import('./pages/PublicDiscover'));
const Welcome = lazyWithRetry(() => import('./pages/Onboarding/Welcome').then(m => ({ default: m.Welcome })));
const QuizIntro = lazyWithRetry(() => import('./pages/Onboarding/QuizIntro'));
const Quiz = lazyWithRetry(() => import('./pages/Onboarding/Quiz'));
const RecommendedSprints = lazyWithRetry(() => import('./pages/Participant/RecommendedSprints'));
const Profile = lazyWithRetry(() => import('./pages/Participant/Profile'));
const CoachProfile = lazyWithRetry(() => import('./pages/Coach/CoachProfile'));
const PublicProfile = lazyWithRetry(() => import('./pages/Participant/PublicProfile'));
const MySprints = lazyWithRetry(() => import('./pages/Participant/MySprints'));
const GrowthDashboard = lazyWithRetry(() => import('./pages/Participant/GrowthDashboard'));
const SprintInviteLanding = lazyWithRetry(() => import('./pages/Participant/SprintInviteLanding'));
const PartnerPage = lazyWithRetry(() => import('./pages/Partner/PartnerPage'));
const PartnerApply = lazyWithRetry(() => import('./pages/Partner/PartnerApply'));
const PartnerDashboard = lazyWithRetry(() => import('./pages/Partner/PartnerDashboard'));

const FocusSelector = lazyWithRetry(() => import('./pages/Onboarding/FocusSelector'));
const StartHerePage = lazyWithRetry(() => import('./pages/Onboarding/StartHere'));
const TrackStarterPage = lazyWithRetry(() => import('./pages/Onboarding/TrackStarterPage'));
const TrackStartHerePage = lazyWithRetry(() => import('./pages/Onboarding/TrackStartHere'));
const CommitmentFraming = lazyWithRetry(() => import('./pages/Onboarding/CommitmentFraming'));
const SprintPayment = lazyWithRetry(() => import('./pages/Onboarding/SprintPayment'));
const TheMap = lazyWithRetry(() => import('./pages/Onboarding/TheMap'));
const CoachWelcome = lazyWithRetry(() => import('./pages/Onboarding/CoachWelcome').then(m => ({ default: m.CoachWelcome })));
const CoachQuizIntro = lazyWithRetry(() => import('./pages/Onboarding/CoachQuizIntro'));
const CoachQuiz = lazyWithRetry(() => import('./pages/Onboarding/CoachQuiz'));
const CoachOnboardingComplete = lazyWithRetry(() => import('./pages/Coach/CoachOnboardingComplete'));
const CoachDashboard = lazyWithRetry(() => import('./pages/Coach/CoachDashboard'));
const CoachSprints = lazyWithRetry(() => import('./pages/Coach/CoachSprints'));
const CoachParticipants = lazyWithRetry(() => import('./pages/Coach/CoachParticipants'));
const CoachEarnings = lazyWithRetry(() => import('./pages/Coach/CoachEarnings'));
const CoachImpact = lazyWithRetry(() => import('./pages/Coach/CoachImpact'));
const CoachSettings = lazyWithRetry(() => import('./pages/Coach/Profile/AccountSettings'));
const CoachEditProfile = lazyWithRetry(() => import('./pages/Coach/Profile/EditProfile'));
const SprintPreviewPage = lazyWithRetry(() => import('./pages/Coach/SprintPreviewPage'));

const ImpactDashboard = lazyWithRetry(() => import('./pages/Participant/Impact/ImpactDashboard'));
const GrowthRewards = lazyWithRetry(() => import('./pages/Participant/Impact/GrowthRewards'));
const Badges = lazyWithRetry(() => import('./pages/Participant/Impact/Badges'));
const ReferralSuccess = lazyWithRetry(() => import('./pages/Participant/Impact/ReferralSuccess'));
const PaymentSuccess = lazyWithRetry(() => import('./pages/Participant/PaymentSuccess'));

const AccountSettings = lazyWithRetry(() => import('./pages/Participant/Profile/AccountSettings'));
const EditProfile = lazyWithRetry(() => import('./pages/Participant/Profile/EditProfile'));
const IdentitySettings = lazyWithRetry(() => import('./pages/Participant/Profile/IdentitySettings'));
const SprintSettings = lazyWithRetry(() => import('./pages/Participant/Profile/SprintSettings'));
const RiseArchive = lazyWithRetry(() => import('./pages/Participant/Profile/RiseArchive'));

const BuyCoins = lazyWithRetry(() => import('./pages/Participant/BuyCoins'));
const NextSprintRecommendation = lazyWithRetry(() => import('./pages/Participant/NextSprintRecommendation'));
const ActiveSprintPage = lazyWithRetry(() => import('./pages/Participant/ActiveSprintPage'));
const SprintPreview = lazyWithRetry(() => import('./pages/Participant/SprintPreview'));
const RiseBlog = lazyWithRetry(() => import('./pages/Participant/RiseBlog'));

const PageLoader: React.FC = () => (
  <div className="flex items-center justify-center min-h-[50vh] w-full">
    <div className="w-8 h-8 border-3 border-[#0E7850] border-t-transparent rounded-full animate-spin"></div>
  </div>
);

const ParticipantHome: React.FC = () => {
  const { user } = useAuth();
  const [hasActive, setHasActive] = React.useState<boolean | null>(null);

  React.useEffect(() => {
    if (!user) {
      setHasActive(false);
      return;
    }
    let resolved = false;
    const timeout = setTimeout(() => {
      if (!resolved) {
        resolved = true;
        setHasActive(false);
      }
    }, 5000);

    let unsub: (() => void) | undefined;
    try {
      unsub = sprintService.subscribeToUserEnrollments(user.id, (enrollments = []) => {
        resolved = true;
        clearTimeout(timeout);
        const active = (Array.isArray(enrollments) ? enrollments : []).some(e => {
          if (!e || e.status !== 'active') return false;
          if (e.completed_at) return false;
          const allDaysCompleted = Array.isArray(e.progress) && e.progress.length > 0 && e.progress.every((p: any) => p?.completed);
          return !allDaysCompleted;
        });
        setHasActive(active);
      });
    } catch (err) {
      console.error('[ParticipantHome] Failed to subscribe to enrollments:', err);
      resolved = true;
      clearTimeout(timeout);
      setHasActive(false);
    }

    return () => {
      clearTimeout(timeout);
      if (typeof unsub === 'function') unsub();
    };
  }, [user]);

  if (hasActive === null) {
    return <PageLoader />;
  }

  return hasActive ? <ActiveSprintPage /> : <NextSprintRecommendation />;
};

const DashboardRedirect: React.FC<{ activeRole: UserRole }> = ({ activeRole }) => {
  if (activeRole === UserRole.COACH) return <Navigate to="/coach/dashboard" replace />;
  if (activeRole === UserRole.ADMIN) return <Navigate to="/admin/dashboard" replace />;
  if (activeRole === UserRole.PARTNER) return <Navigate to="/partner/dashboard" replace />;
  return <ParticipantHome />;
};

interface ProtectedRouteProps {
  children: React.ReactNode;
  roles: UserRole[];
}

const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children, roles }) => {
  const { user, activeRole, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-[#FAFAFA]">
        <div className="w-10 h-10 border-4 border-[#0E7850] border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // Admins bypass role checks
  if (user.role === UserRole.ADMIN) return <>{children}</>;

  const hasAccess = roles.includes(user.role as UserRole) || roles.includes(activeRole);

  if (!hasAccess) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
};

export const AppRoutes: React.FC = () => {
  const { user, activeRole } = useAuth();
  const location = useLocation();

  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignUpPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/" element={
          user 
            ? <Navigate to={`/dashboard${location.search}`} replace />
            : <HomePage />
        } />
        <Route path="/welcome" element={<HomePage />} />
        <Route path="/recommended" element={<RecommendedSprints />} />
        <Route path="/partner" element={<PartnerPage />} />
        <Route path="/partner/apply" element={<PartnerApply />} />
        <Route path="/partner/dashboard" element={<ProtectedRoute roles={[UserRole.PARTNER, UserRole.ADMIN]}><PartnerDashboard /></ProtectedRoute>} />
        
        {/* Consolidated Onboarding Paths */}
        <Route path="/onboarding/welcome" element={<Welcome />} />
        <Route path="/onboarding/focus-selector" element={<FocusSelector />} />
        <Route path="/onboarding/start-here" element={<StartHerePage />} />
        <Route path="/onboarding/start-here/:sprintId" element={<StartHerePage />} />
        <Route path="/track-starter/:trackId" element={<TrackStarterPage />} />
        <Route path="/onboarding/track-starter/:trackId" element={<TrackStarterPage />} />
        <Route path="/track-start-here/:trackId/:sprintId" element={<TrackStartHerePage />} />
        <Route path="/onboarding/track-start-here/:trackId/:sprintId" element={<TrackStartHerePage />} />
        <Route path="/onboarding/description/:sprintId" element={<SprintLandingPage />} />
        <Route path="/onboarding/commitment" element={<CommitmentFraming />} />
        <Route path="/onboarding/sprint-payment" element={<SprintPayment />} />
        <Route path="/onboarding/map" element={<TheMap />} />
        <Route path="/onboarding/intro" element={<QuizIntro />} />
        <Route path="/onboarding/quiz" element={<Quiz />} />
        
        {/* Coach Specific Onboarding */}
        <Route path="/onboarding/coach/welcome" element={<CoachWelcome />} />
        <Route path="/onboarding/coach/intro" element={<CoachQuizIntro />} />
        <Route path="/onboarding/coach/quiz" element={<CoachQuiz />} />
        <Route path="/coach/onboarding/complete" element={<CoachOnboardingComplete />} />
        <Route path="/join/:referralCode/:sprintId" element={<SprintInviteLanding />} />
        
        {/* Authenticated Dashboard Core */}
        <Route path="/dashboard" element={
          <ProtectedRoute roles={[UserRole.COACH, UserRole.PARTICIPANT, UserRole.ADMIN, UserRole.PARTNER]}>
            <DashboardRedirect activeRole={activeRole} />
          </ProtectedRoute>
        } />
        
        {/* Coach Track */}
        <Route element={<ProtectedRoute roles={[UserRole.COACH]}><CoachLayout /></ProtectedRoute>}>
           <Route path="/coach/dashboard" element={<CoachDashboard />} />
           <Route path="/coach/sprints" element={<CoachSprints />} />
           <Route path="/coach/participants" element={<CoachParticipants />} />
           <Route path="/coach/earnings" element={<CoachEarnings />} />
           <Route path="/coach/impact" element={<CoachImpact />} />
           <Route path="/coach/profile" element={<CoachProfile />} />
           <Route path="/coach/profile/settings" element={<CoachSettings />} />
           <Route path="/coach/profile/settings/edit" element={<CoachEditProfile />} />
        </Route>
        <Route path="/coach/sprint/new" element={<ProtectedRoute roles={[UserRole.COACH]}><CreateSprint /></ProtectedRoute>} />
        <Route path="/coach/sprint/edit/:sprintId" element={<ProtectedRoute roles={[UserRole.COACH, UserRole.ADMIN]}><EditSprint /></ProtectedRoute>} />
        <Route path="/coach/sprint/preview/:sprintId" element={<ProtectedRoute roles={[UserRole.COACH, UserRole.ADMIN]}><SprintPreviewPage /></ProtectedRoute>} />
        
        {/* Participant Track */}
        {/* Public Discover */}
        <Route path="/discover" element={<PublicDiscover />} />

        <Route element={<ProtectedRoute roles={[UserRole.PARTICIPANT, UserRole.PARTNER]}><ParticipantLayout /></ProtectedRoute>}>
           <Route path="/explore" element={<DiscoverSprints />} />
           <Route path="/my-sprints" element={<MySprints />} />
           <Route path="/profile" element={<Profile />} />
           <Route path="/profile/settings" element={<AccountSettings />} />
           <Route path="/profile/settings/edit" element={<EditProfile />} />
           <Route path="/profile/settings/identity" element={<IdentitySettings />} />
           <Route path="/profile/settings/sprint" element={<SprintSettings />} />
            <Route path="/profile/archive" element={<RiseArchive />} />
            <Route path="/profile/hall-of-rise" element={<Badges />} />
           <Route path="/profile/:userId" element={<PublicProfile />} />
           <Route path="/growth" element={<GrowthDashboard />} />
           <Route path="/impact" element={<ImpactDashboard />} />
           <Route path="/impact/rewards" element={<GrowthRewards />} />
           <Route path="/impact/badges" element={<Badges />} />
           <Route path="/buy-coins" element={<BuyCoins />} />
           <Route path="/participant/active-sprint" element={<Navigate to="/my-sprints" replace />} />
           <Route path="/participant/next-sprint" element={<NextSprintRecommendation />} />
           <Route path="/participant/next-sprint/:sprintId" element={<NextSprintRecommendation />} />
           <Route path="/participant/recommendation" element={<NextSprintRecommendation />} />
        </Route>

        {/* Public & Preview Day Success */}
        <Route path="/participant/day-success" element={<DaySuccessPage />} />

        {/* Public RiseBlog routes */}
        <Route element={<ParticipantLayout />}>
           <Route path="/blog" element={<RiseBlog />} />
           <Route path="/blog/:postId" element={<RiseBlog />} />
           <Route path="/:audienceSlug/:blogSlug" element={<RiseBlog />} />
        </Route>
        
        <Route path="/participant/sprint/:enrollmentId" element={
            <ProtectedRoute roles={[UserRole.PARTICIPANT, UserRole.COACH, UserRole.ADMIN, UserRole.PARTNER]}>
                <ParticipantLayout>
                    <SprintView />
                </ParticipantLayout>
            </ProtectedRoute>
        } />
        
        <Route path="/impact/success" element={<ReferralSuccess />} />
        <Route path="/payment-success" element={<PaymentSuccess />} />
        <Route path="/payment/sprint/:sprintId" element={<SprintPayment />} />
        <Route path="/payment/:sprintId" element={<SprintPayment />} />
        <Route path="/payment" element={<SprintPayment />} />
        <Route path="/challenge/:id" element={<ChallengeActionSetup />} />
        <Route path="/challenge" element={<ChallengeActionSetup />} />
        <Route path="/sprint/:sprintId" element={<SprintLandingPage />} />
        
        {/* Admin Track */}
        <Route path="/admin/role-selector" element={<ProtectedRoute roles={[UserRole.ADMIN]}><RoleSelectorPage /></ProtectedRoute>} />
        <Route path="/admin/dashboard" element={<ProtectedRoute roles={[UserRole.ADMIN]}><AdminDashboard /></ProtectedRoute>} />
        <Route path="/admin/user/:userId" element={<ProtectedRoute roles={[UserRole.ADMIN]}><AdminUserDetail /></ProtectedRoute>} />
        <Route path="/admin/analytics/user/:identifier" element={<ProtectedRoute roles={[UserRole.ADMIN]}><UserAnalyticsDetail /></ProtectedRoute>} />
        <Route path="/admin/coach/:coachId" element={<ProtectedRoute roles={[UserRole.ADMIN]}><AdminCoachDetail /></ProtectedRoute>} />
        <Route path="/admin/track/new" element={<ProtectedRoute roles={[UserRole.ADMIN]}><CreateTrack /></ProtectedRoute>} />
        <Route path="/admin/track/edit/:trackId" element={<ProtectedRoute roles={[UserRole.ADMIN]}><EditTrack /></ProtectedRoute>} />
        <Route path="/track/:trackId" element={<TrackDescriptionPage />} />
        
        <Route path="/sprint/preview/:sprintId" element={<SprintPreview />} />
        <Route path="/sprint" element={<Navigate to="/discover" replace />} />
        <Route path="/sprints" element={<Navigate to="/discover" replace />} />
        <Route path="/track" element={<Navigate to="/discover" replace />} />
        <Route path="/tracks" element={<Navigate to="/discover" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
};
