import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider, useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import { ProtectedRoute } from './components/ui';

import Login from './pages/public/Login';
import VerifyChallan from './pages/public/VerifyChallan';
import AccessDenied from './pages/public/AccessDenied';

import StudentDashboard from './pages/student/Dashboard';
import Fee from './pages/student/Fee';
import Registration from './pages/student/Registration';
import MyCourses from './pages/student/MyCourses';
import DateSheet from './pages/student/DateSheet';
import TakeExam from './pages/student/TakeExam';
import Results from './pages/student/Results';

import AdminDashboard from './pages/admin/AdminDashboard';
import Courses from './pages/admin/Courses';
import Challans from './pages/admin/Challans';
import WindowReports from './pages/admin/WindowReports';
import Exams from './pages/admin/Exams';
import PublishResults from './pages/admin/PublishResults';
import Ledger from './pages/admin/Ledger';

function Home() {
  const { user, token } = useAuth();
  if (!token || !user) return <Navigate to="/login" replace />;
  return <Navigate to={user.role === 'admin' ? '/admin' : '/student'} replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Toaster position="bottom-right" toastOptions={{ duration: 4000, style: { border: '2px solid #16140f', borderRadius: 6, boxShadow: '3px 3px 0 #16140f', background: '#fffdf8', color: '#16140f', fontSize: 14, fontWeight: 500 } }} />
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/verify" element={<VerifyChallan />} />
          <Route path="/denied" element={<AccessDenied />} />
          <Route path="/student" element={<ProtectedRoute role="student"><Layout /></ProtectedRoute>}>
            <Route index element={<StudentDashboard />} />
            <Route path="fee" element={<Fee />} />
            <Route path="register" element={<Registration />} />
            <Route path="courses" element={<MyCourses />} />
            <Route path="datesheet" element={<DateSheet />} />
            <Route path="exam/:id" element={<TakeExam />} />
            <Route path="results" element={<Results />} />
          </Route>
          <Route path="/admin" element={<ProtectedRoute role="admin"><Layout /></ProtectedRoute>}>
            <Route index element={<AdminDashboard />} />
            <Route path="courses" element={<Courses />} />
            <Route path="challans" element={<Challans />} />
            <Route path="window" element={<WindowReports />} />
            <Route path="exams" element={<Exams />} />
            <Route path="results" element={<PublishResults />} />
            <Route path="ledger" element={<Ledger />} />
          </Route>
          <Route path="*" element={<Home />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
