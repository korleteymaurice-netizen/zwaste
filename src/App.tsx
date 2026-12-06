import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { NotFound, PublicLayout, RequireRole } from './components/layout';
import { LandingPage } from './pages/LandingPage';
import { SignInPage, SignUpPage } from './pages/Auth';
import { FindPage } from './pages/Find';
import { CollectorProfilePage, BookPage } from './pages/Collector';
import { BookingsPage, BookingDetailPage } from './pages/ResidentBookings';
import {
  CollectorLayout,
  CollectorOverview,
  CollectorRequests,
  CollectorSchedule,
  CollectorServices,
  CollectorProfileSettings,
} from './pages/CollectorArea';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<PublicLayout />}>
          <Route index element={<LandingPage />} />
          <Route path="find" element={<FindPage />} />
          <Route path="collectors/:collectorId" element={<CollectorProfilePage />} />
          <Route path="collectors/:collectorId/book" element={<RequireRole role="resident"><BookPage /></RequireRole>} />
          <Route path="sign-in" element={<SignInPage />} />
          <Route path="sign-up" element={<SignUpPage />} />
          <Route path="bookings" element={<RequireRole role="resident"><BookingsPage /></RequireRole>} />
          <Route path="bookings/:bookingId" element={<RequireRole role="resident"><BookingDetailPage /></RequireRole>} />
          <Route path="*" element={<NotFound />} />
        </Route>

        {/* Collector workspace has its own navigation shell, separate from the public site. */}
        <Route path="collector" element={<RequireRole role="collector"><CollectorLayout /></RequireRole>}>
          <Route index element={<CollectorOverview />} />
          <Route path="requests" element={<CollectorRequests />} />
          <Route path="schedule" element={<CollectorSchedule />} />
          <Route path="services" element={<CollectorServices />} />
          <Route path="profile" element={<CollectorProfileSettings />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
