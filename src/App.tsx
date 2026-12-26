import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppStoreProvider } from "@/store/AppStore";
import { ConfirmProvider } from "@/components/ConfirmDialog";
import { ReloadPrompt } from "@/components/ReloadPrompt";
import { InstallPromptToast } from "@/components/InstallPromptToast";
import { AppLockProvider } from "@/components/AppLock";
import AppShell from "@/components/AppShell";
import { PaymentPrompt } from "@/components/PaymentPrompt";
import TripsPage from "@/pages/TripsPage";
import GroupPage from "@/pages/GroupPage";
import TripPickerPage from "@/pages/TripPickerPage";
import MePage from "@/pages/MePage";
import { PersonalStoreProvider } from "@/store/PersonalStore";
import PersonalDashboardPage from "@/pages/PersonalDashboardPage";
import PersonalExpensesPage from "@/pages/PersonalExpensesPage";
import MonthDetailPage from "@/pages/MonthDetailPage";
import LendingPage from "@/pages/LendingPage";
import HowToPage from "@/pages/HowToPage";
import NotFound from "./pages/NotFound.tsx";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <AppStoreProvider>
        <ConfirmProvider>
          <AppLockProvider>
          <PersonalStoreProvider>
          <BrowserRouter>
            <Routes>
              <Route element={<AppShell />}>
                <Route path="/" element={<TripsPage />} />
                <Route path="/trip/:id" element={<GroupPage />} />
                <Route path="/expenses" element={<TripPickerPage title="Expenses" subtitle="Across your trips" target="expenses" />} />
                <Route path="/balances" element={<TripPickerPage title="Balances" subtitle="Across your trips" target="balances" />} />
                <Route path="/requests" element={<TripPickerPage title="Requests" subtitle="Across your trips" target="requests" />} />
                <Route path="/me" element={<MePage />} />
                <Route path="/how-to" element={<HowToPage />} />
                {/* Personal mode routes */}
                <Route path="/personal">
                  <Route index element={<PersonalDashboardPage />} />
                  <Route path="expenses" element={<PersonalExpensesPage />} />
                  <Route path="expenses/:year/:month" element={<MonthDetailPage />} />
                  <Route path="lending" element={<LendingPage />} />
                </Route>
              </Route>
              <Route path="*" element={<NotFound />} />
            </Routes>
            <PaymentPrompt />
          </BrowserRouter>
          </PersonalStoreProvider>
          <ReloadPrompt />
          <InstallPromptToast />
          </AppLockProvider>
        </ConfirmProvider>
      </AppStoreProvider>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
