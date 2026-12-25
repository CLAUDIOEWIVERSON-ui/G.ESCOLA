"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { supabase } from "@/lib/supabase/client";
import { useI18n } from "@/lib/i18n/LanguageContext";
import { isTurmaEmVigorPermitida } from "@/lib/turmaFilters";
import {
  Calendar,
  Download,
  Loader2,
  MapPin,
  Shield,
  BookOpen,
  Edit3,
  Check,
  Coffee,
  AlertCircle,
  User,
  Book,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Clock,
  X,
  Layers,
  PenTool,
  RotateCcw,
  Smartphone,
  RotateCw,
  CalendarOff,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { cn, getCleanTurmaName } from "@/lib/utils";
import Image from "next/image";
import navalMissionLogo from '@/src/assets/images/regenerated_image_1782409801823.png';
import { format, startOfWeek, addDays } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import { useUser } from "@/lib/auth/UserContext";
import { UserWorkspaceHeader } from "@/components/UserWorkspaceHeader";
import { downloadElementAsPDF } from "@/lib/printDocumentUtils";
import { fetchWithAuth } from "@/lib/api";

// Helper to fetch Brazil holidays (Simplified for this version)
const BRAZIL_HOLIDAYS = [
  { date: "2026-01-01", name: "Confraternização Universal" },
  { date: "2026-02-17", name: "Carnaval" },
  { date: "2026-04-03", name: "Sexta-feira Santa" },
  { date: "2026-04-21", name: "Tiradentes" },
  { date: "2026-05-01", name: "Dia do Trabalho" },
  { date: "2026-06-04", name: "Corpus Christi" },
  { date: "2026-09-07", name: "Independência do Brasil" },
  { date: "2026-10-12", name: "Nossa Senhora Aparecida" },
  { date: "2026-11-02", name: "Finados" },
  { date: "2026-11-15", name: "Proclamação da República" },
  { date: "2026-12-25", name: "Natal" },
];

export default function HorarioPage() {
  const { t, language } = useI18n();
  const { profile } = useUser();
  const isNifStudent = profile?.role === "aluno" && profile?.isNifStudent;
  const isAcompanhanteUser = profile?.role === "acompanhante";
  const isLockedSingleTurma = isNifStudent || isAcompanhanteUser;

  const [cursos, setCursos] = useState<any[]>([]);
  const [turmas, setTurmas] = useState<any[]>([]);
  const [disciplinas, setDisciplinas] = useState<any[]>([]);
  const [instrutores, setInstrutores] = useState<any[]>([]);
  const [materias, setMaterias] = useState<any[]>([]);
  const [selectedCursoId, setSelectedCursoId] = useState("");
  const [selectedTurmaId, setSelectedTurmaId] = useState("");

  useEffect(() => {
    if (isLockedSingleTurma && profile?.turma_id) {
      setSelectedTurmaId(profile.turma_id);
      if (turmas.length > 0) {
        const assignedTurma = turmas.find((tu) => tu.id === profile.turma_id);
        if (assignedTurma?.curso_id) {
          setSelectedCursoId(assignedTurma.curso_id);
        }
      }
    }
  }, [isLockedSingleTurma, profile, turmas]);
  const [isEditMode, setIsEditMode] = useState(false);
  const [printOrientation, setPrintOrientation] = useState<
    "portrait" | "landscape"
  >("landscape");
  const printRef = useRef<HTMLDivElement>(null);

  const isBlockedLegacySignature = (val?: string | null) =>
    Boolean(val && /munaretto|heitor\s+marco/i.test(val));

  // Coordinator Signature state
  const [signatureName, setSignatureName] = useState<string>(() => {
    if (typeof window !== "undefined") {
      const storedName = localStorage.getItem("horario_signature_name") || "";
      if (isBlockedLegacySignature(storedName)) {
        localStorage.removeItem("horario_signature_name");
        localStorage.removeItem("horario_signature_rank");
        const storedRole = localStorage.getItem("horario_signature_role") || "";
        if (/munaretto|comandante/i.test(storedRole)) {
          localStorage.removeItem("horario_signature_role");
        }
        return "";
      }
      return storedName;
    }
    return "";
  });

  const [signatureRank, setSignatureRank] = useState<string>(() => {
    if (typeof window !== "undefined") {
      const storedRank = localStorage.getItem("horario_signature_rank") || "";
      if (isBlockedLegacySignature(storedRank)) {
        localStorage.removeItem("horario_signature_rank");
        return "";
      }
      return storedRank;
    }
    return "";
  });

  const [signatureRole, setSignatureRole] = useState<string>(() => {
    if (typeof window !== "undefined") {
      const storedRole = localStorage.getItem("horario_signature_role") || "";
      if (isBlockedLegacySignature(storedRole)) {
        localStorage.removeItem("horario_signature_role");
        return language === "pt" ? "Coordenador de Cursos" : "Course Coordinator";
      }
      return (
        storedRole ||
        (language === "pt" ? "Coordenador de Cursos" : "Course Coordinator")
      );
    }
    return language === "pt" ? "Coordenador de Cursos" : "Course Coordinator";
  });

  const [showSignatureSettings, setShowSignatureSettings] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const storedName = localStorage.getItem("horario_signature_name") || "";
    const storedRank = localStorage.getItem("horario_signature_rank") || "";
    const storedRole = localStorage.getItem("horario_signature_role") || "";
    if (
      isBlockedLegacySignature(storedName) ||
      isBlockedLegacySignature(storedRank) ||
      isBlockedLegacySignature(storedRole)
    ) {
      localStorage.removeItem("horario_signature_name");
      localStorage.removeItem("horario_signature_rank");
      if (/munaretto|comandante/i.test(storedRole)) {
        localStorage.removeItem("horario_signature_role");
        setSignatureRole(
          language === "pt" ? "Coordenador de Cursos" : "Course Coordinator",
        );
      }
      setSignatureName("");
      setSignatureRank("");
    }
  }, [language]);

  const handleSignatureNameChange = (val: string) => {
    setSignatureName(val);
    if (typeof window !== "undefined") {
      localStorage.setItem("horario_signature_name", val);
    }
  };

  const handleSignatureRankChange = (val: string) => {
    setSignatureRank(val);
    if (typeof window !== "undefined") {
      localStorage.setItem("horario_signature_rank", val);
    }
  };

  const handleSignatureRoleChange = (val: string) => {
    setSignatureRole(val);
    if (typeof window !== "undefined") {
      localStorage.setItem("horario_signature_role", val);
    }
  };

  const handleResetSignature = () => {
    setSignatureName("");
    setSignatureRank("");
    const defaultRole =
      language === "pt" ? "Coordenador de Cursos" : "Course Coordinator";
    setSignatureRole(defaultRole);
    if (typeof window !== "undefined") {
      localStorage.removeItem("horario_signature_name");
      localStorage.removeItem("horario_signature_rank");
      localStorage.removeItem("horario_signature_role");
    }
    toast.success(
      language === "pt"
        ? "Assinatura do coordenador redefinida para o padrão."
        : "Coordinator signature reset to default.",
    );
  };

  // Editable Schedule State
  const [scheduleData, setScheduleData] = useState<Record<string, any>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [mobileViewMode, setMobileViewMode] = useState<"cards" | "table">("cards");
  const [mobileSelectedDay, setMobileSelectedDay] = useState<string>("all");

  const selectedTurma = turmas.find((tu) => tu.id === selectedTurmaId);
  const selectedCurso = cursos.find((cu) => cu.id === selectedCursoId);

  // Fetch schedule data when turma changes
  const fetchSchedule = useMemo(
    () => async (turmaId: string) => {
      if (!turmaId) {
        setScheduleData({});
        return;
      }
      try {
        const { data } = await supabase
          .from("horarios")
          .select("data")
          .eq("turma_id", turmaId)
          .single();

        if (data) {
          setScheduleData(data.data || {});
        } else {
          setScheduleData({});
        }
      } catch (err) {
        console.error("Error fetching schedule:", err);
        setScheduleData({});
      }
    },
    [],
  );

  useEffect(() => {
    const run = async () => {
      await fetchSchedule(selectedTurmaId);
    };
    run();
  }, [selectedTurmaId, fetchSchedule]);

  async function handleSave() {
    if (!selectedTurmaId) return;
    setIsSaving(true);
    try {
      // Try to upsert to 'horarios' table
      const { error } = await supabase.from("horarios").upsert(
        {
          turma_id: selectedTurmaId,
          data: scheduleData,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "turma_id" },
      );

      if (error) {
        console.error("Save error:", error);
        toast.error(
          language === "pt"
            ? "Erro ao salvar o horário."
            : "Error saving schedule.",
        );
      } else {
        toast.success(
          language === "pt"
            ? "Horário salvo com sucesso!"
            : "Schedule saved successfully!",
        );
        setIsEditMode(false);
      }
    } catch (err) {
      console.error("Failed to save schedule:", err);
    } finally {
      setIsSaving(false);
    }
  }

  const [backupScheduleData, setBackupScheduleData] = useState<
    Record<string, any>
  >({});

  const handleCancelEdit = () => {
    setScheduleData(backupScheduleData);
    setIsEditMode(false);
    toast.info(
      language === "pt"
        ? "Edição cancelada. As alterações foram descartadas."
        : "Editing canceled. Changes discarded.",
    );
  };

  const handleToggleEdit = () => {
    if (isEditMode) {
      handleSave();
    } else {
      setBackupScheduleData(JSON.parse(JSON.stringify(scheduleData)));
      setIsEditMode(true);
    }
  };
  const [currentDate, setCurrentDate] = useState<Date>(new Date());

  // Synchronize currentDate with course/class period
  useEffect(() => {
    if (selectedTurma && selectedTurma.data_inicio) {
      // Use T00:00:00 to parse in local time to avoid timezone offset shifts
      const startDate = new Date(selectedTurma.data_inicio + "T00:00:00");
      const endDate = selectedTurma.data_fim
        ? new Date(selectedTurma.data_fim + "T00:00:00")
        : null;
      const today = new Date();

      if (!isNaN(startDate.getTime())) {
        if (
          endDate &&
          !isNaN(endDate.getTime()) &&
          today >= startDate &&
          today <= endDate
        ) {
          // If today is within course dates, use today as current date
          setCurrentDate(today);
        } else {
          // Otherwise default to course start date
          setCurrentDate(startDate);
        }
      }
    }
  }, [selectedTurmaId, selectedTurma]);

  const weekStart = useMemo(
    () => startOfWeek(currentDate, { weekStartsOn: 1 }),
    [currentDate],
  );
  const weekEnd = useMemo(() => addDays(weekStart, 4), [weekStart]);
  const weekPeriodFormatted = useMemo(
    () => `${format(weekStart, "dd/MM")} a ${format(weekEnd, "dd/MM/yyyy")}`,
    [weekStart, weekEnd],
  );

  const handlePrevWeek = () => {
    setCurrentDate((prev) => addDays(prev, -7));
  };
  const handleNextWeek = () => {
    setCurrentDate((prev) => addDays(prev, 7));
  };
  const handleCurrentWeek = () => {
    setCurrentDate(new Date());
  };

  const weekOptions = useMemo(() => {
    const options = [];

    // Determine base dates based on course period if available
    let start = selectedTurma?.data_inicio
      ? new Date(selectedTurma.data_inicio + "T00:00:00")
      : new Date();
    let end = selectedTurma?.data_fim
      ? new Date(selectedTurma.data_fim + "T00:00:00")
      : null;

    if (isNaN(start.getTime())) start = new Date();

    const baseWeekStart = startOfWeek(start, { weekStartsOn: 1 });

    if (end && !isNaN(end.getTime())) {
      // Generate options for all weeks from start date to end date
      const endWeekStart = startOfWeek(end, { weekStartsOn: 1 });
      let current = new Date(baseWeekStart);
      let idx = 1;

      // Limit to reasonable max weeks to prevent rendering too many options or causing infinite loops
      const maxWeeks = 60;
      while (current <= endWeekStart && idx <= maxWeeks) {
        const s = new Date(current);
        const e = addDays(s, 4);
        const label = `${format(s, "dd/MM")} a ${format(e, "dd/MM/yyyy")}`;
        options.push({
          date: s,
          label: `${language === "pt" ? "Semana" : "Week"} ${idx} (${label})`,
          isCurrent:
            format(currentDate, "yyyy-MM-dd") === format(s, "yyyy-MM-dd"),
        });
        current.setDate(current.getDate() + 7);
        idx++;
      }
    } else {
      // Default fallback: generate 4 weeks back and 12 weeks ahead from the starting week
      for (let i = -4; i <= 12; i++) {
        const s = addDays(baseWeekStart, i * 7);
        const e = addDays(s, 4);
        const label = `${format(s, "dd/MM")} a ${format(e, "dd/MM/yyyy")}`;
        options.push({
          date: s,
          label:
            i === 0
              ? `${label} (${language === "pt" ? "Semana Atual" : "Current Week"})`
              : label,
          isCurrent: i === 0,
        });
      }
    }

    return options;
  }, [selectedTurma, language, currentDate]);

  // Generate 50min class + 10min break slots from 08:00 to 16:00
  const slots = useMemo(() => {
    const items = [];
    let currentHour = 8;
    let currentMin = 0;

    while (currentHour < 16) {
      // Class Slot
      const start = `${currentHour.toString().padStart(2, "0")}:${currentMin.toString().padStart(2, "0")}`;

      // End of 50 min class
      currentMin += 50;
      if (currentMin >= 60) {
        currentHour += Math.floor(currentMin / 60);
        currentMin = currentMin % 60;
      }
      const end = `${currentHour.toString().padStart(2, "0")}:${currentMin.toString().padStart(2, "0")}`;

      items.push({
        id: `class-${start}`,
        time: `${start} - ${end}`,
        type: "class" as const,
      });

      // 10 min Break
      if (currentHour < 16) {
        const breakStart = end;
        currentMin += 10;
        if (currentMin >= 60) {
          currentHour += Math.floor(currentMin / 60);
          currentMin = currentMin % 60;
        }
        const breakEnd = `${currentHour.toString().padStart(2, "0")}:${currentMin.toString().padStart(2, "0")}`;

        items.push({
          id: `break-${breakStart}`,
          time: `${breakStart} - ${breakEnd}`,
          type: "interval" as const,
        });
      }
    }
    return items;
  }, []);

  const weekDays = [
    { key: "monday", label: t.schedule.monday, date: weekStart },
    { key: "tuesday", label: t.schedule.tuesday, date: addDays(weekStart, 1) },
    {
      key: "wednesday",
      label: t.schedule.wednesday,
      date: addDays(weekStart, 2),
    },
    {
      key: "thursday",
      label: t.schedule.thursday,
      date: addDays(weekStart, 3),
    },
    { key: "friday", label: t.schedule.friday, date: addDays(weekStart, 4) },
  ];

  useEffect(() => {
    async function fetchData() {
      const { data: c } = await supabase
        .from("cursos")
        .select("*")
        .is("deleted_at", null)
        .order("nome");
      const { data: tu } = await supabase
        .from("turmas")
        .select("*")
        .is("deleted_at", null)
        .order("nome");
      const studentTurmaRow = (tu || []).find((item: any) => item.id === profile?.turma_id);
      const cursoById = new Map<string, any>();
      (c || []).forEach((item: any) => {
        if (item?.id) cursoById.set(item.id, item);
      });

      let filteredCls = (tu || []).filter((item: any) => {
        if (item.id === profile?.turma_id) return true;
        const linkedCurso = item.curso_id ? cursoById.get(item.curso_id) : undefined;
        return isTurmaEmVigorPermitida(item, linkedCurso);
      });
      if (profile?.role === "instrutor" && profile?.grupo_responsavel) {
        if (profile.grupo_responsavel === "MAN") {
          filteredCls = filteredCls.filter(
            (item: any) => item.grupo_responsavel === "MAN",
          );
        } else if (profile.grupo_responsavel === "GAT") {
          filteredCls = filteredCls.filter(
            (item: any) => item.grupo_responsavel === "GAT",
          );
        } else if (profile.grupo_responsavel === "AMBOS") {
          filteredCls = filteredCls.filter(
            (item: any) =>
              item.grupo_responsavel === "MAN" ||
              item.grupo_responsavel === "GAT",
          );
        }
      }
      setTurmas(filteredCls);

      const activeCursoIds = new Set(
        filteredCls.map((item: any) => item.curso_id).filter(Boolean),
      );
      let filteredCuts = (c || []).filter(
        (item: any) =>
          activeCursoIds.has(item.id) ||
          (studentTurmaRow && item.id === studentTurmaRow.curso_id),
      );
      if (profile?.role === "instrutor" && profile?.grupo_responsavel) {
        if (profile.grupo_responsavel === "MAN") {
          filteredCuts = filteredCuts.filter(
            (item: any) => item.grupo_responsavel === "MAN",
          );
        } else if (profile.grupo_responsavel === "GAT") {
          filteredCuts = filteredCuts.filter(
            (item: any) => item.grupo_responsavel === "GAT",
          );
        } else if (profile.grupo_responsavel === "AMBOS") {
          filteredCuts = filteredCuts.filter(
            (item: any) =>
              item.grupo_responsavel === "MAN" ||
              item.grupo_responsavel === "GAT",
          );
        }
      }
      setCursos(filteredCuts);

      const { data: d } = await supabase
        .from("disciplinas")
        .select("*")
        .is("deleted_at", null)
        .order("nome");
      if (d) setDisciplinas(d);
      const { data: mm } = await supabase
        .from("materias_modulos")
        .select("*")
        .is("deleted_at", null)
        .order("nome");
      if (mm) setMaterias(mm);
      const [{ data: i }, apiInstrRes] = await Promise.all([
        supabase
          .from("profiles")
          .select("*")
          .eq("role", "instrutor"),
        fetchWithAuth("/api/v1/instrutores")
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      ]);

      const combinedInstructors: any[] = [];
      const seenIds = new Set<string>();
      const seenNames = new Set<string>();

      const pushInstructor = (prof: any) => {
        const id = String(prof?.id || "").trim();
        const name = String(prof?.full_name || "").trim();
        if (!name) return;
        const nameKey = name.toLowerCase();
        if ((id && seenIds.has(id)) || seenNames.has(nameKey)) return;
        if (id) seenIds.add(id);
        seenNames.add(nameKey);
        combinedInstructors.push({
          id: id || name,
          full_name: name,
          grupo_responsavel: prof?.grupo_responsavel || null,
        });
      };

      if (i) {
        i.forEach(pushInstructor);
      }

      if (Array.isArray(apiInstrRes?.instrutores)) {
        apiInstrRes.instrutores.forEach(pushInstructor);
      }

      if (apiInstrRes?.profilesMap && typeof apiInstrRes.profilesMap === "object") {
        Object.entries(apiInstrRes.profilesMap).forEach(([id, full_name]) => {
          pushInstructor({ id, full_name });
        });
      }

      if (tu) {
        tu.forEach((t: any) => {
          const name = (t.instrutor || "").trim();
          if (name && !seenNames.has(name.toLowerCase())) {
            seenNames.add(name.toLowerCase());
            combinedInstructors.push({
              id: name,
              full_name: name,
            });
          }
        });
      }

      setInstrutores(combinedInstructors);
    }
    fetchData();
  }, [profile]);

  const [isDownloadingPDF, setIsDownloadingPDF] = useState(false);

  const handleDownloadPDF = async () => {
    if (!selectedTurmaId) return;
    try {
      setIsDownloadingPDF(true);
      const turmaClean = (selectedTurma?.nome || "turma").replace(/[^a-zA-Z0-9_-]/g, "_");
      await downloadElementAsPDF("schedule-print-container", {
        orientation: "landscape",
        filename: `horario_semanal_${turmaClean}.pdf`,
        scale: 2,
      });
    } catch (err) {
      console.error("Failed to generate schedule PDF:", err);
      toast.error(
        language === "pt"
          ? "Não foi possível gerar o arquivo PDF do horário."
          : "Could not generate schedule PDF.",
      );
    } finally {
      setIsDownloadingPDF(false);
    }
  };

  const updateCell = (
    slotId: string,
    dayKey: string,
    field: string,
    value: string,
  ) => {
    const weekKey = format(weekStart, "yyyy-MM-dd");
    setScheduleData((prev) => ({
      ...prev,
      [`${weekKey}_${slotId}-${dayKey}`]: {
        ...(prev[`${weekKey}_${slotId}-${dayKey}`] ||
          prev[`${slotId}-${dayKey}`] ||
          {}),
        [field]: value,
      },
    }));
  };

  const patchCell = (
    slotId: string,
    dayKey: string,
    patch: Record<string, string>,
  ) => {
    const weekKey = format(weekStart, "yyyy-MM-dd");
    setScheduleData((prev) => ({
      ...prev,
      [`${weekKey}_${slotId}-${dayKey}`]: {
        ...(prev[`${weekKey}_${slotId}-${dayKey}`] ||
          prev[`${slotId}-${dayKey}`] ||
          {}),
        ...patch,
      },
    }));
  };

  const getCellData = (slotId: string, dayKey: string) => {
    const weekKey = format(weekStart, "yyyy-MM-dd");
    return (
      scheduleData[`${weekKey}_${slotId}-${dayKey}`] ||
      scheduleData[`${slotId}-${dayKey}`] || {
        subjectId: "",
        instructorId: "",
        room: "",
        courseId: "",
      }
    );
  };

  const filteredDisciplinas = useMemo(() => {
    if (!selectedCursoId) return disciplinas;
    return disciplinas.filter((d) => d.curso_id === selectedCursoId);
  }, [disciplinas, selectedCursoId]);

  const isHoliday = (date: Date) => {
    const dStr = format(date, "yyyy-MM-dd");
    return BRAZIL_HOLIDAYS.find((h) => h.date === dStr);
  };

  return (
    <div className="space-y-6 col-print-style">
      <style
        dangerouslySetInnerHTML={{
          __html: `
        @media print {
          /* Setup page size and margin to 0 for maximum control of margins via container */
          @page { 
            size: A4 ${printOrientation}; 
            margin: 0 !important;
          }
          
          /* Force color printing across standard browsers */
          * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            color-adjust: exact !important;
            box-shadow: none !important;
          }

          /* Hide absolutely everything that is not the print container or one of its descendants */
          body * {
            visibility: hidden !important;
          }
          .print-container, .print-container * {
            visibility: visible !important;
          }

          /* Collapse all elements except the printable area and its descendants */
          *:not(.print-container):not(.print-container *) {
            height: 0 !important;
            min-height: 0 !important;
            max-height: 0 !important;
            margin: 0 !important;
            padding: 0 !important;
            border: none !important;
            box-shadow: none !important;
            overflow: visible !important;
          }

          /* Reset html, body and ancestors of .print-container to be clean block structures */
          html, body {
            background: white !important;
            width: 100% !important;
            height: auto !important;
            min-height: auto !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow: visible !important;
            position: relative !important;
            display: block !important;
          }

          .col-print-style {
            margin: 0 !important;
            margin-top: 0 !important;
            padding: 0 !important;
            padding-top: 0 !important;
            top: 0 !important;
            transform: none !important;
            perspective: none !important;
            position: static !important;
            width: 100% !important;
            max-width: 100% !important;
            height: auto !important;
            min-height: 0 !important;
            box-shadow: none !important;
            border: none !important;
            display: block !important;
            overflow: visible !important;
          }

          /* Ensure .print-container fits tightly against the top of page 1 */
          .print-container {
            position: relative !important;
            left: auto !important;
            top: 0 !important;
            transform: none !important;
            width: 100% !important;
            max-width: 100% !important;
            min-width: 100% !important;
            margin: 0 !important;
            margin-top: 0 !important;
            padding: ${printOrientation === "landscape" ? "2mm 4mm 2mm 4mm" : "3mm 5mm 3mm 5mm"} !important;
            border: none !important;
            border-radius: 0 !important;
            box-shadow: none !important;
            display: flex !important;
            flex-direction: column !important;
            background: white !important;
            box-sizing: border-box !important;
            height: auto !important;
            min-height: auto !important;
            overflow: visible !important;
            page-break-after: auto !important;
            page-break-before: auto !important;
            page-break-inside: auto !important;
          }

          /* Avoid dividing individual rows weirdly across pages but allow the table itself to split */
          tr { 
            page-break-inside: avoid !important; 
            page-break-after: auto !important;
          }
          table {
            page-break-inside: auto !important;
            width: 100% !important;
            border-collapse: collapse !important;
          }

          .print-container, .print-container * {
            border-radius: 0 !important;
          }

          /* Differentiate top header and bottom footer block elements */
          .print-header-top {
            border-bottom: 1.5px solid #94a3b8 !important;
          }
          .print-header-bottom {
            border-top: 1.5px solid #94a3b8 !important;
            border-bottom: none !important;
          }

          /* Signature block in print */
          .print-signature-block {
            page-break-inside: avoid !important;
            break-inside: avoid !important;
            background: #ffffff !important;
          }

          /* Portrait or Landscape specific layout scaling */
          ${
            printOrientation === "landscape"
              ? `
            /* LANDSCAPE PRESENTATION */
            .print-header-top {
              padding: 3px 6px !important;
              background-color: #ffffff !important;
              color: #000000 !important;
            }
            .print-header-top .flex.items-center.gap-4 {
              margin-bottom: 2px !important;
              gap: 6px !important;
            }
            .print-header-top img {
              width: 36px !important;
              height: 36px !important;
              max-width: 36px !important;
              max-height: 36px !important;
            }
            .print-header-top h1 {
              font-size: 9.5px !important;
              line-height: 1.1 !important;
            }
            .print-header-top p {
              font-size: 7px !important;
              margin-top: 0.5px !important;
            }
            .print-header h2 {
              font-size: 15px !important;
              line-height: 1.1 !important;
            }
            .print-header-grid {
              gap: 6px !important;
            }
            .print-header-title-container > * + * {
              margin-top: 1px !important;
            }
            .print-period-badge {
              padding: 2px 6px !important;
              border-radius: 4px !important;
              border-color: #cbd5e1 !important;
            }
            .print-period-badge span:first-child {
              font-size: 10.5px !important;
            }
            .print-period-badge span:last-child {
              font-size: 6.5px !important;
              margin-top: 0.5px !important;
            }
            .print-content {
              padding: 0 !important;
              background: white !important;
              margin-top: 2px !important;
              margin-bottom: 2px !important;
            }
            .print-content th {
              padding: 2px 1px !important;
              background-color: #f8fafc !important;
              border-bottom: 1.5px solid #94a3b8 !important;
            }
            .print-content th span {
              font-size: 7.5px !important;
            }
            .print-content td {
              padding: 1px !important;
              height: auto !important;
            }
            /* First/Time column scaling */
            .print-content td:first-child {
              padding: 1px !important;
              width: 50px !important;
            }
            .print-content td:first-child div {
              font-size: 7.5px !important;
            }
            /* Grid schedule cards inside td elements */
            .print-content .min-h-\\[105px\\],
            .print-content .min-h-\\[140px\\] {
              min-height: 36px !important;
              height: auto !important;
              padding: 2px 3px !important;
              border-radius: 3px !important;
              background-color: #f8fafc !important;
              border: 1px solid #e2e8f0 !important;
              display: flex !important;
              flex-direction: column !important;
              overflow: visible !important;
            }
            .print-content .min-h-\\[105px\\] span,
            .print-content .min-h-\\[105px\\] p,
            .print-content .min-h-\\[105px\\] div,
            .print-content .min-h-\\[140px\\] span,
            .print-content .min-h-\\[140px\\] p,
            .print-content .min-h-\\[140px\\] div {
              font-size: 7px !important;
              line-height: 1.05 !important;
              white-space: normal !important;
              word-break: break-word !important;
              overflow: visible !important;
              text-overflow: clip !important;
              display: block !important;
              -webkit-line-clamp: unset !important;
              line-clamp: unset !important;
            }
            .print-content .min-h-\\[105px\\] svg,
            .print-content .min-h-\\[140px\\] svg {
              width: 7px !important;
              height: 7px !important;
            }
            /* Interval/Lunch slot compact presentation */
            .print-content tr[class*="bg-slate-50"] td {
              padding: 1px !important;
            }
            .print-content tr[class*="bg-slate-50"] span {
              font-size: 6.5px !important;
              letter-spacing: 0.2em !important;
            }
            .print-signature-block {
              display: flex !important;
              flex-direction: column !important;
              align-items: flex-end !important;
              justify-content: flex-end !important;
              padding: 3px 6px 1px 6px !important;
              margin-top: 2px !important;
              border-top: 1px solid #cbd5e1 !important;
            }
            .print-signature-block .signature-line {
              width: 170px !important;
              height: 8px !important;
              margin-bottom: 2px !important;
              border-bottom: 1.5px solid #000000 !important;
            }
            .print-signature-block span, .print-signature-block p {
              font-size: 7px !important;
              line-height: 1.1 !important;
            }
            .print-header-bottom {
              padding: 2px 6px !important;
              background-color: #ffffff !important;
              color: #000000 !important;
            }
            .print-header-bottom p, .print-header-bottom span {
              font-size: 6.5px !important;
            }
          `
              : `
            /* PORTRAIT PRESENTATION */
            .print-header-top {
              padding: 4px 8px !important;
              background-color: #ffffff !important;
              color: #000000 !important;
            }
            .print-header-top .flex.items-center.gap-4 {
              margin-bottom: 2px !important;
              gap: 8px !important;
            }
            .print-header-top img {
              width: 42px !important;
              height: 42px !important;
              max-width: 42px !important;
              max-height: 42px !important;
            }
            .print-header-top h1 {
              font-size: 11px !important;
              line-height: 1.1 !important;
            }
            .print-header-top p {
              font-size: 7.5px !important;
              margin-top: 0.5px !important;
            }
            .print-header h2 {
              font-size: 17px !important;
              line-height: 1.1 !important;
            }
            .print-header-grid {
              gap: 8px !important;
            }
            .print-header-title-container > * + * {
              margin-top: 1.5px !important;
            }
            .print-period-badge {
              padding: 3px 8px !important;
              border-radius: 6px !important;
              border-color: #cbd5e1 !important;
            }
            .print-period-badge span:first-child {
              font-size: 11.5px !important;
            }
            .print-period-badge span:last-child {
              font-size: 7px !important;
              margin-top: 0.5px !important;
            }
            .print-content {
              padding: 0 !important;
              background: white !important;
              margin-top: 3px !important;
              margin-bottom: 3px !important;
            }
            .print-content th {
              padding: 3px 1.5px !important;
              background-color: #f8fafc !important;
              border-bottom: 1.5px solid #94a3b8 !important;
            }
            .print-content th span {
              font-size: 8px !important;
            }
            .print-content td {
              padding: 1.5px !important;
              height: auto !important;
            }
            /* First/Time column scaling */
            .print-content td:first-child {
              padding: 1.5px !important;
              width: 58px !important;
            }
            .print-content td:first-child div {
              font-size: 8px !important;
            }
            /* Grid schedule cards inside td elements */
            .print-content .min-h-\\[105px\\],
            .print-content .min-h-\\[140px\\] {
              min-height: 48px !important;
              height: auto !important;
              padding: 2.5px 4px !important;
              border-radius: 3px !important;
              background-color: #f8fafc !important;
              border: 1px solid #e2e8f0 !important;
              display: flex !important;
              flex-direction: column !important;
              overflow: visible !important;
            }
            .print-content .min-h-\\[105px\\] span,
            .print-content .min-h-\\[105px\\] p,
            .print-content .min-h-\\[105px\\] div,
            .print-content .min-h-\\[140px\\] span,
            .print-content .min-h-\\[140px\\] p,
            .print-content .min-h-\\[140px\\] div {
              font-size: 7.5px !important;
              line-height: 1.1 !important;
              white-space: normal !important;
              word-break: break-word !important;
              overflow: visible !important;
              text-overflow: clip !important;
              display: block !important;
              -webkit-line-clamp: unset !important;
              line-clamp: unset !important;
            }
            .print-content .min-h-\\[105px\\] svg,
            .print-content .min-h-\\[140px\\] svg {
              width: 7.5px !important;
              height: 7.5px !important;
            }
            /* Interval/Lunch slot compact presentation */
            .print-content tr[class*="bg-slate-50"] td {
              padding: 1.5px !important;
            }
            .print-content tr[class*="bg-slate-50"] span {
              font-size: 7px !important;
              letter-spacing: 0.25em !important;
            }
            .print-signature-block {
              display: flex !important;
              flex-direction: column !important;
              align-items: flex-end !important;
              justify-content: flex-end !important;
              padding: 4px 8px 2px 8px !important;
              margin-top: 3px !important;
              border-top: 1px solid #cbd5e1 !important;
            }
            .print-signature-block .signature-line {
              width: 200px !important;
              height: 12px !important;
              margin-bottom: 2px !important;
              border-bottom: 1.5px solid #000000 !important;
            }
            .print-signature-block span, .print-signature-block p {
              font-size: 7.5px !important;
              line-height: 1.15 !important;
            }
            .print-header-bottom {
              padding: 3px 8px !important;
              background-color: #ffffff !important;
              color: #000000 !important;
            }
            .print-header-bottom p, .print-header-bottom span {
              font-size: 7px !important;
            }
          `
          }

          /* White header/footer block elements */
          .print-header, .print-header * {
            background-color: #ffffff !important;
            color: #000000 !important;
          }
          .print-content .holiday-extra-cell {
            background-color: #ede9fe !important;
            border: 1.5px solid #7c3aed !important;
            color: #4c1d95 !important;
          }
          .print-content .holiday-extra-cell * {
            color: #4c1d95 !important;
          }
          .print-header span, .print-header p, .print-header h2 {
            color: #000000 !important;
          }

          /* Ensure layout fonts look crisp and color adjustments are accurate */
          .print-content .text-neutral-950,
          .print-content .text-slate-800 {
            color: #000000 !important;
            font-weight: 800 !important;
          }
          .print-content .text-neutral-500,
          .print-content .text-slate-600 {
            color: #334155 !important;
            font-weight: 600 !important;
          }
          .print-content .text-neutral-400,
          .print-content .text-slate-400 {
            color: #64748b !important;
          }
        }
      `,
        }}
      />

      {isNifStudent && (
        <div className="print:hidden">
          <UserWorkspaceHeader />
        </div>
      )}

      {/* Header Panel */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 sm:gap-6 print:hidden">
        <div>
          <h1 className="text-xl sm:text-3xl font-black text-slate-900 tracking-tight flex items-center gap-2.5 sm:gap-3">
            <Calendar className="text-blue-600 shrink-0 w-6 h-6 sm:w-8 sm:h-8" />
            <span>{t.schedule.weeklySchedule}</span>
          </h1>
          <p className="text-slate-500 font-medium text-xs sm:text-sm ml-8 sm:ml-11">
            {t.reportCard.subtitle}
          </p>
        </div>

        {profile?.role !== "aluno" && profile?.role !== "convidado" && (
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            {!isLockedSingleTurma && (
              <div className="flex items-center gap-2">
                {isEditMode && (
                  <button
                    onClick={handleCancelEdit}
                    disabled={isSaving}
                    type="button"
                    className="flex items-center gap-1.5 sm:gap-2 px-3.5 py-2 sm:px-5 sm:py-2.5 rounded-xl sm:rounded-2xl text-xs sm:text-sm font-black uppercase tracking-wider sm:tracking-widest transition-all bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 shadow-md cursor-pointer disabled:opacity-50"
                  >
                    <X size={16} />
                    {language === "pt" ? "Cancelar" : "Cancel"}
                  </button>
                )}
                <button
                  onClick={handleToggleEdit}
                  disabled={isSaving || !selectedTurmaId}
                  className={cn(
                    "flex items-center gap-1.5 sm:gap-2 px-3.5 py-2 sm:px-5 sm:py-2.5 rounded-xl sm:rounded-2xl text-xs sm:text-sm font-black uppercase tracking-wider sm:tracking-widest transition-all shadow-lg disabled:opacity-50 cursor-pointer",
                    isEditMode
                      ? "bg-emerald-600 text-white shadow-emerald-200 hover:bg-emerald-700 mobile-only-neon-3d neon-tone-emerald"
                      : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 shadow-slate-100 mobile-only-neon-3d neon-tone-blue",
                  )}
                >
                  {isSaving ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : isEditMode ? (
                    <Check size={16} />
                  ) : (
                    <Edit3 size={16} />
                  )}
                  {isEditMode
                    ? language === "pt"
                      ? "Salvar"
                      : "Save"
                    : language === "pt"
                      ? "Editar"
                      : "Edit"}
                </button>
              </div>
            )}

            {selectedTurmaId && !isEditMode && (
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl sm:rounded-2xl border border-slate-200 shadow-inner">
                <button
                  type="button"
                  onClick={() => setPrintOrientation("portrait")}
                  className={cn(
                    "px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg sm:rounded-xl text-[10px] font-black uppercase tracking-widest transition-all cursor-pointer select-none",
                    printOrientation === "portrait"
                      ? "bg-neutral-950 text-white shadow-sm"
                      : "text-slate-500 hover:text-slate-800",
                  )}
                >
                  {language === "pt" ? "Retrato" : "Portrait"}
                </button>
                <button
                  type="button"
                  onClick={() => setPrintOrientation("landscape")}
                  className={cn(
                    "px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg sm:rounded-xl text-[10px] font-black uppercase tracking-widest transition-all cursor-pointer select-none",
                    printOrientation === "landscape"
                      ? "bg-neutral-950 text-white shadow-sm"
                      : "text-slate-500 hover:text-slate-800",
                  )}
                >
                  {language === "pt" ? "Paisagem" : "Landscape"}
                </button>
              </div>
            )}

            {selectedTurmaId && !isEditMode && !isAcompanhanteUser && (
              <button
                type="button"
                onClick={() => setShowSignatureSettings(!showSignatureSettings)}
                className={cn(
                  "flex items-center gap-1.5 sm:gap-2 px-3.5 py-2 sm:px-4 sm:py-2.5 rounded-xl sm:rounded-2xl text-xs font-black uppercase tracking-wider transition-all border shadow-sm cursor-pointer",
                  showSignatureSettings
                    ? "bg-blue-50 text-blue-700 border-blue-200"
                    : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50",
                )}
                title={language === "pt" ? "Configurar Assinatura do Coordenador" : "Configure Coordinator Signature"}
              >
                <PenTool size={15} className="text-blue-600" />
                <span>{language === "pt" ? "Assinatura" : "Signature"}</span>
              </button>
            )}

            <button
              onClick={handleDownloadPDF}
              disabled={isEditMode || !selectedTurmaId || isDownloadingPDF}
              className="flex items-center gap-1.5 sm:gap-2 bg-[#0f172a] text-white px-4 py-2 sm:px-5 sm:py-2.5 rounded-xl sm:rounded-2xl text-xs sm:text-sm font-black uppercase tracking-wider sm:tracking-widest hover:bg-slate-800 transition-all shadow-xl shadow-slate-200 disabled:opacity-50 disabled:grayscale cursor-pointer"
              title={language === "pt" ? "Baixar quadro de horários em arquivo PDF" : "Download schedule grid as PDF"}
            >
              {isDownloadingPDF ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
              <span>{isDownloadingPDF ? (language === "pt" ? "Gerando PDF..." : "Generating...") : t.schedule.print}</span>
            </button>
          </div>
        )}
      </div>

      {/* Mobile Portrait Orientation Hint (Shown in mobile portrait only when viewing full grid/edit table) */}
      {(isEditMode || mobileViewMode === "table") && (
        <div
          role="status"
          className="flex md:hidden landscape:hidden items-center gap-3 p-3 rounded-2xl bg-amber-50 border-2 border-amber-300 text-amber-950 shadow-sm print:hidden"
        >
          <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-sm relative">
            <Smartphone size={18} className="-rotate-12" />
            <RotateCw size={11} className="absolute -bottom-1 -right-1 bg-amber-900 text-white rounded-full p-0.5" />
          </div>
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-[11px] font-black uppercase tracking-wider text-amber-950">
              {language === "pt"
                ? "Deslize para o lado ou vire o celular"
                : "Swipe sideways or rotate phone"}
            </p>
            <p className="text-[10px] font-semibold text-amber-900 leading-snug">
              {language === "pt"
                ? "Deslize a grade horizontalmente ou volte para o modo Lista para leitura direta."
                : "Scroll the grid sideways or switch back to List view for direct reading."}
            </p>
          </div>
        </div>
      )}

      {/* Coordinator Signature Configuration Panel (Screen only) */}
      {showSignatureSettings && profile?.role !== "aluno" && profile?.role !== "convidado" && profile?.role !== "acompanhante" && (
        <div className="bg-white p-5 rounded-[2rem] border border-blue-100 shadow-lg shadow-blue-500/5 print:hidden space-y-4 animate-fade-in">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-blue-50 flex items-center justify-center text-blue-600">
                <PenTool size={16} />
              </div>
              <div>
                <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider">
                  {language === "pt" ? "Assinatura do Coordenador (Impressão)" : "Coordinator Signature (Print)"}
                </h4>
                <p className="text-[10px] text-slate-400 font-medium">
                  {language === "pt"
                    ? "Configure o nome, posto e cargo para exibição no rodapé impresso do detalhe semanal"
                    : "Configure name, rank, and role for display in the printed schedule footer"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleResetSignature}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[10px] font-bold text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-all cursor-pointer"
              title={language === "pt" ? "Redefinir para padrão" : "Reset to default"}
            >
              <RotateCcw size={12} />
              <span>{language === "pt" ? "Redefinir" : "Reset"}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div className="space-y-1.5">
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">
                {language === "pt" ? "Nome Completo do Coordenador" : "Coordinator Full Name"}
              </label>
              <input
                type="text"
                value={signatureName}
                onChange={(e) => handleSignatureNameChange(e.target.value)}
                placeholder={language === "pt" ? "Ex: NOME COMPLETO DO OFICIAL" : "Ex: FULL NAME"}
                className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 uppercase"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">
                {language === "pt" ? "Posto / Graduação" : "Rank / Title"}
              </label>
              <input
                type="text"
                value={signatureRank}
                onChange={(e) => handleSignatureRankChange(e.target.value)}
                placeholder={language === "pt" ? "Ex: Capitão-de-Corveta (T)" : "Ex: Lieutenant Commander"}
                className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1">
                {language === "pt" ? "Função / Cargo" : "Role / Title"}
              </label>
              <input
                type="text"
                value={signatureRole}
                onChange={(e) => handleSignatureRoleChange(e.target.value)}
                placeholder={language === "pt" ? "Coordenador de Cursos" : "Course Coordinator"}
                className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          </div>
        </div>
      )}

      {/* Selectors */}
      <div className="bg-white p-4 sm:p-6 rounded-2xl sm:rounded-[2.5rem] border border-slate-100 shadow-sm grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6 print:hidden">
        {isLockedSingleTurma ? (
          <div className="space-y-2 col-span-1 md:col-span-2 flex flex-col justify-center bg-white text-black">
            <span className="text-[10px] font-black text-black uppercase tracking-widest px-1">
              {isAcompanhanteUser
                ? (language === "pt" ? "Turma Acompanhada" : "Assigned Class")
                : (language === "pt" ? "Sua Matrícula e Turma" : "Your Registration & Class")}
            </span>
            <div className="flex flex-wrap gap-3 items-center mt-1">
              <span className="px-4 py-2 bg-white text-black font-extrabold text-xs md:text-sm rounded-2xl border border-black uppercase tracking-wider">
                {selectedCurso?.nome
                  ? selectedCurso.nome.toLowerCase().startsWith("curso")
                    ? selectedCurso.nome
                    : `Curso: ${selectedCurso.nome}`
                  : "..."}
              </span>
              <span className="px-4 py-2 bg-white text-black font-extrabold text-xs md:text-sm rounded-2xl border border-black uppercase tracking-wider">
                {selectedTurma?.nome
                  ? selectedTurma.nome.toLowerCase().startsWith("turma")
                    ? selectedTurma.nome
                    : `Turma: ${selectedTurma.nome}`
                  : "..."}
              </span>
            </div>
          </div>
        ) : (
          <>
            <div className="space-y-2">
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1 flex items-center gap-2">
                <BookOpen size={12} /> {t.nav.courses}
              </label>
              <select
                value={selectedCursoId}
                onChange={(e) => {
                  setSelectedCursoId(e.target.value);
                  setSelectedTurmaId("");
                }}
                className="w-full px-5 py-4 bg-slate-50 border-none rounded-2xl focus:ring-4 focus:ring-blue-500/10 transition-all outline-none text-sm font-bold text-slate-800 appearance-none cursor-pointer"
              >
                <option value="">{t.courses.selectCourse}</option>
                {cursos.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1 flex items-center gap-2">
                <Calendar size={12} /> {t.nav.classes}
              </label>
              <select
                value={selectedTurmaId}
                onChange={(e) => setSelectedTurmaId(e.target.value)}
                disabled={!selectedCursoId}
                className="w-full px-5 py-4 bg-slate-50 border-none rounded-2xl focus:ring-4 focus:ring-blue-500/10 transition-all outline-none text-sm font-bold text-slate-800 appearance-none cursor-pointer disabled:opacity-50"
              >
                <option value="">{t.attendance.selectClass}</option>
                {turmas
                  .filter((tu) => {
                    const statusLower = (tu.status || "").toString().toLowerCase().trim();
                    const isArquivada = Boolean(tu.arquivada) === true || statusLower === "arquivada" || statusLower === "arquivado";
                    return !isArquivada && (tu.curso_id === selectedCursoId || !selectedCursoId);
                  })
                  .map((tu) => (
                    <option key={tu.id} value={tu.id}>
                      {tu.nome}
                    </option>
                  ))}
              </select>
            </div>
          </>
        )}

        <div className="space-y-2">
          <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-1 flex items-center gap-2 flex-wrap">
            <Clock size={12} className="text-blue-500" />{" "}
            {language === "pt" ? "Semana" : "Week"}
          </label>
          <div className="flex items-center gap-1 bg-slate-50 border border-slate-100 rounded-2xl p-1 h-[56px]">
            {/* Prev Week */}
            <button
              type="button"
              onClick={handlePrevWeek}
              disabled={!selectedTurmaId}
              className="text-slate-405 hover:text-slate-800 hover:bg-white rounded-xl transition-all cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed shrink-0 flex items-center justify-center h-11 w-11 shadow-sm border border-transparent hover:border-slate-100"
              title={language === "pt" ? "Semana anterior" : "Previous week"}
            >
              <ChevronLeft size={16} />
            </button>

            {/* Select Input container */}
            <div className="relative flex-1">
              <select
                value={format(weekStart, "yyyy-MM-dd")}
                onChange={(e) => {
                  const selectedD = new Date(e.target.value + "T00:00:00");
                  setCurrentDate(selectedD);
                }}
                disabled={!selectedTurmaId}
                className="w-full px-1 py-2.5 bg-transparent outline-none text-xs font-bold text-slate-800 appearance-none cursor-pointer disabled:opacity-30 text-center"
              >
                {weekOptions.map((opt) => (
                  <option
                    key={format(opt.date, "yyyy-MM-dd")}
                    value={format(opt.date, "yyyy-MM-dd")}
                  >
                    {opt.label}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={12}
                className="absolute right-1 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              />
            </div>

            {/* Next Week */}
            <button
              type="button"
              onClick={handleNextWeek}
              disabled={!selectedTurmaId}
              className="text-slate-405 hover:text-slate-800 hover:bg-white rounded-xl transition-all cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed shrink-0 flex items-center justify-center h-11 w-11 shadow-sm border border-transparent hover:border-slate-100"
              title={language === "pt" ? "Próxima semana" : "Next week"}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>

      <AnimatePresence mode="wait">
        {selectedTurmaId ? (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex flex-col items-center"
          >
            {/* Elegant Schedule Container */}
            <div
              id="schedule-print-container"
              ref={printRef}
              className="w-full max-w-[1200px] bg-white rounded-2xl md:rounded-3xl shadow-xl border border-slate-100 overflow-hidden flex flex-col font-sans mb-8 print-container"
            >
              {/* Specialized Header */}
              <div className="bg-white px-4 py-4 sm:px-6 sm:py-5 md:px-8 md:py-5 text-slate-800 relative overflow-hidden print-header print-header-top border-b border-slate-200">
                <div className="flex items-center gap-3 sm:gap-4 mb-3 sm:mb-4">
                  <div className="w-12 h-12 sm:w-20 sm:h-20 md:w-24 md:h-24 shrink-0 flex items-center justify-center overflow-hidden bg-white">
                    <img
                      src={typeof navalMissionLogo === 'string' ? navalMissionLogo : (navalMissionLogo as any)?.src || navalMissionLogo}
                      alt="Logo Missão de Assessoria Naval"
                      className="w-full h-full object-contain shrink-0"
                    />
                  </div>
                  <div className="text-left flex flex-col justify-center min-w-0">
                    <h1 className="text-[11px] sm:text-sm md:text-base font-black tracking-wide sm:tracking-wider text-slate-900 uppercase leading-tight">
                      MISSÃO DE ASSESSORIA NAVAL DO BRASIL EM SÃO TOMÉ E PRÍNCIPE
                    </h1>
                    <p className="text-[10px] sm:text-[11px] font-black tracking-widest text-slate-500 uppercase mt-0.5 leading-tight">
                      Detalhe Semanal de Aulas
                    </p>
                  </div>
                </div>

                <div className="relative z-10 grid grid-cols-1 md:grid-cols-3 gap-3 md:gap-6 print-header-grid">
                  <div className="md:col-span-2 space-y-1 print-header-title-container min-w-0">
                    <div className="flex items-center">
                      <span className={cn("text-[10px] sm:text-[11px] font-black uppercase tracking-widest leading-tight", isNifStudent ? "text-black" : "text-blue-600")}>
                        {selectedCurso?.nome}
                      </span>
                    </div>
                    <h2 className="text-lg sm:text-2xl md:text-3xl font-black tracking-tight leading-tight text-black animate-fade-in">
                      {getCleanTurmaName(selectedTurma, selectedCurso?.nome, language === 'pt' ? 'Turma Única' : 'Single Class')}
                    </h2>
                  </div>

                  <div className="flex flex-col md:items-end justify-center">
                    <p className={cn("text-[9px] font-black uppercase tracking-[0.2em] mb-1 leading-none", isNifStudent ? "text-black" : "text-slate-400")}>
                      {t.schedule.period.toUpperCase()}
                    </p>

                    {/* Beautiful, static/read-only period badge for both Screen and Print */}
                    <div className={cn("border px-3 py-1.5 sm:px-4 sm:py-2 rounded-xl flex flex-col md:items-end shadow-sm print-period-badge", isNifStudent ? "bg-white border-black text-black" : "bg-slate-50 border-slate-200")}>
                      <span className={cn("text-sm sm:text-base md:text-lg font-black tracking-tight leading-tight", isNifStudent ? "text-black" : "text-slate-800")}>
                        {weekPeriodFormatted}
                      </span>
                      <span className={cn("text-[9px] font-bold uppercase tracking-widest mt-0.5 leading-none", isNifStudent ? "text-black" : "text-slate-400")}>
                        {format(weekStart, "MMMM yyyy", { locale: ptBR })}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Grid Table & Mobile Dimensioned Cards */}
              <div className={cn("p-2.5 sm:p-4 md:p-5 flex-1 print-content space-y-3", isNifStudent ? "bg-white text-black" : "bg-slate-50")}>
                {isEditMode && (
                  <div className="mb-3 p-2.5 bg-blue-50/80 border border-blue-200/80 rounded-xl flex items-center justify-between text-xs text-blue-900 no-print print:hidden">
                    <div className="flex items-center gap-2">
                      <Edit3 size={14} className="text-blue-600 shrink-0" />
                      <span className="font-medium text-[11px] leading-tight">
                        {language === "pt"
                          ? "Modo de Edição: todos os horários estão visíveis para inclusão. Ao salvar, os horários não preenchidos serão ocultados automaticamente."
                          : "Edit Mode: all time slots are visible for configuration. When saved, unfilled slots will be hidden automatically."}
                      </span>
                    </div>
                  </div>
                )}

                {/* Mobile View Mode & Weekday Filter Controls */}
                {!isEditMode && (
                  <div className="md:hidden print:hidden space-y-2.5 bg-white p-3 rounded-2xl border border-slate-200 shadow-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                        {language === "pt" ? "Visualização Mobile" : "Mobile View"}
                      </span>
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setMobileViewMode("cards")}
                          className={cn(
                            "px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer",
                            mobileViewMode === "cards"
                              ? "bg-blue-600 text-white border border-blue-700 shadow-xs mobile-only-neon-3d neon-tone-blue neon-3d-btn-active"
                              : "bg-slate-100 text-slate-700 border border-slate-200"
                          )}
                        >
                          {language === "pt" ? "Lista / Dia" : "Day Cards"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setMobileViewMode("table")}
                          className={cn(
                            "px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer",
                            mobileViewMode === "table"
                              ? "bg-blue-600 text-white border border-blue-700 shadow-xs mobile-only-neon-3d neon-tone-indigo neon-3d-btn-active"
                              : "bg-slate-100 text-slate-700 border border-slate-200"
                          )}
                        >
                          {language === "pt" ? "Grade" : "Grid"}
                        </button>
                      </div>
                    </div>

                    {mobileViewMode === "cards" && (
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 custom-scrollbar">
                        <button
                          type="button"
                          onClick={() => setMobileSelectedDay("all")}
                          className={cn(
                            "px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider shrink-0 transition-all cursor-pointer",
                            mobileSelectedDay === "all"
                              ? "bg-blue-600 text-white border border-blue-700 shadow-xs mobile-only-neon-3d neon-tone-blue neon-3d-btn-active"
                              : "bg-slate-100 text-slate-700 border border-slate-200"
                          )}
                        >
                          {language === "pt" ? "Todos" : "All"}
                        </button>
                        {weekDays.map((day, dayIdx) => {
                          const shortDay = day.label.slice(0, 3);
                          const isSelected = mobileSelectedDay === day.key;
                          const dayTones = ['neon-tone-cyan', 'neon-tone-emerald', 'neon-tone-purple', 'neon-tone-amber', 'neon-tone-rose', 'neon-tone-indigo', 'neon-tone-teal'];
                          const dayTone = dayTones[dayIdx % dayTones.length];
                          return (
                            <button
                              key={`mob-day-tab-${day.key}`}
                              type="button"
                              onClick={() => setMobileSelectedDay(day.key)}
                              className={cn(
                                "px-2.5 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider shrink-0 transition-all cursor-pointer mobile-only-neon-3d",
                                dayTone,
                                isSelected
                                  ? "bg-blue-600 text-white border border-blue-700 shadow-xs neon-3d-btn-active"
                                  : "bg-slate-100 text-slate-700 border border-slate-200 opacity-85"
                              )}
                            >
                              {shortDay} {format(day.date, "dd/MM")}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Mobile Dimensioned Day-by-Day Cards View */}
                {!isEditMode && mobileViewMode === "cards" && (
                  <div className="md:hidden print:hidden space-y-3">
                    {(() => {
                      const daysToShow =
                        mobileSelectedDay === "all"
                          ? weekDays
                          : weekDays.filter((d) => d.key === mobileSelectedDay);

                      const hasDayAnyContent = (dayKey: string, dayDate: Date) => {
                        if (isHoliday(dayDate)) return true;
                        return slots.some((slot) => {
                          if (slot.type !== "class") return false;
                          const cell = getCellData(slot.id, dayKey);
                          return !!(
                            cell.subjectId ||
                            cell.customSubject ||
                            cell.instructorId ||
                            cell.customInstructor ||
                            cell.room ||
                            cell.topicId ||
                            cell.topic ||
                            cell.modulo === "PROVAS" ||
                            cell.modulo === "PROVA" ||
                            cell.modulo === "FERIADO_EXTRAORDINARIO"
                          );
                        });
                      };

                      const anyWeekContent = daysToShow.some((d) => hasDayAnyContent(d.key, d.date));

                      if (!anyWeekContent) {
                        return (
                          <div className="py-10 px-4 text-center bg-white rounded-2xl border border-slate-200 shadow-xs space-y-2">
                            <Clock className="w-8 h-8 text-slate-300 mx-auto" />
                            <p className="text-xs font-black text-slate-700 uppercase tracking-wider">
                              {language === "pt"
                                ? "Nenhum horário preenchido para este período"
                                : "No scheduled classes for this period"}
                            </p>
                            {profile?.role !== "aluno" &&
                              profile?.role !== "convidado" &&
                              !isNifStudent && (
                                <button
                                  type="button"
                                  onClick={handleToggleEdit}
                                  className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer bg-blue-600 hover:bg-blue-700 text-white shadow-xs"
                                >
                                  <Edit3 size={14} />
                                  <span>{language === "pt" ? "Preencher Horários" : "Fill Schedule"}</span>
                                </button>
                              )}
                          </div>
                        );
                      }

                      return daysToShow.map((day) => {
                        const holiday = isHoliday(day.date);
                        const dayFilledSlots = slots.filter((slot) => {
                          if (slot.type !== "class") return false;
                          const cell = getCellData(slot.id, day.key);
                          return !!(
                            cell.subjectId ||
                            cell.customSubject ||
                            cell.instructorId ||
                            cell.customInstructor ||
                            cell.room ||
                            cell.topicId ||
                            cell.topic ||
                            cell.modulo === "PROVAS" ||
                            cell.modulo === "PROVA" ||
                            cell.modulo === "FERIADO_EXTRAORDINARIO"
                          );
                        });

                        if (mobileSelectedDay === "all" && !holiday && dayFilledSlots.length === 0) {
                          return null;
                        }

                        return (
                          <div
                            key={`mobile-day-card-${day.key}`}
                            className={cn(
                              "rounded-2xl border overflow-hidden shadow-xs",
                              isNifStudent ? "bg-white border-black" : "bg-white border-slate-200"
                            )}
                          >
                            <div
                              className={cn(
                                "px-3.5 py-2.5 border-b flex items-center justify-between gap-2",
                                isNifStudent ? "bg-white border-black" : "bg-slate-50 border-slate-200"
                              )}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <Calendar size={14} className={isNifStudent ? "text-black shrink-0" : "text-blue-600 shrink-0"} />
                                <span className="text-xs font-black uppercase tracking-wider text-slate-900 truncate">
                                  {day.label}
                                </span>
                              </div>
                              <span className={cn(
                                "text-[11px] font-black font-mono px-2 py-0.5 rounded-lg border shrink-0",
                                isNifStudent ? "border-black text-black bg-white" : "border-slate-200 text-slate-700 bg-white"
                              )}>
                                {format(day.date, "dd/MM")}
                              </span>
                            </div>

                            <div className="p-3 space-y-2.5">
                              {holiday ? (
                                <div className="py-5 px-3 rounded-xl bg-slate-50 border border-slate-200 text-center flex flex-col items-center gap-1.5">
                                  <AlertCircle size={18} className="text-slate-500" />
                                  <span className="text-xs font-black uppercase tracking-wider text-slate-700">
                                    {holiday.name}
                                  </span>
                                </div>
                              ) : dayFilledSlots.length === 0 ? (
                                <div className="py-5 text-center text-xs font-semibold text-slate-400">
                                  {language === "pt"
                                    ? "Nenhuma aula programada para este dia."
                                    : "No classes scheduled for this day."}
                                </div>
                              ) : (
                                dayFilledSlots.map((slot) => {
                                  const cell = getCellData(slot.id, day.key);
                                  const cellDiscObj = disciplinas.find((d) => d.id === cell.subjectId);
                                  const cellTopicObj = materias.find((m) => m.id === cell.topicId);
                                  const isExtraordinaryHolidayCell =
                                    cell.subjectId === "__feriado_extraordinario__" ||
                                    cell.modulo === "FERIADO_EXTRAORDINARIO";
                                  const isExtraClassCell =
                                    !isExtraordinaryHolidayCell &&
                                    (cell.subjectId === "__extraclasse__" ||
                                      /extra[\s-]*classe/i.test(cell.customSubject || "") ||
                                      /extra[\s-]*classe/i.test(cell.modulo || ""));
                                  const isExamCell =
                                    !isExtraordinaryHolidayCell &&
                                    !isExtraClassCell &&
                                    (cell.modulo === "PROVAS" ||
                                      cell.modulo === "PROVA" ||
                                      (cell.customSubject && /prova|exame/i.test(cell.customSubject)) ||
                                      (cell.topic && /prova|exame/i.test(cell.topic)));
                                  const currentModulo =
                                    cell.modulo ||
                                    (cellDiscObj?.modulo_index
                                      ? String(cellDiscObj.modulo_index)
                                      : isExtraClassCell
                                        ? ""
                                        : "1");
                                  const moduloLabel =
                                    currentModulo === "PROVAS"
                                      ? language === "pt"
                                        ? "PROVAS"
                                        : "EXAMS"
                                      : !currentModulo && isExtraClassCell
                                        ? language === "pt"
                                          ? "ATIVIDADE"
                                          : "ACTIVITY"
                                        : isNaN(Number(currentModulo))
                                          ? currentModulo
                                          : language === "pt"
                                            ? `Módulo ${currentModulo}`
                                            : `Module ${currentModulo}`;

                                  const instructorLabel = (() => {
                                    const custom = (cell.customInstructor || "").trim();
                                    if (custom) return custom;
                                    const found = instrutores.find((i) => i.id === cell.instructorId)?.full_name;
                                    if (found) return found;
                                    const rawId = String(cell.instructorId || "").trim();
                                    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawId);
                                    return (!isUuid && rawId) || (selectedTurma?.instrutor || "").trim() || "Instrutor";
                                  })();

                                  if (isExtraordinaryHolidayCell) {
                                    return (
                                      <div
                                        key={`mob-slot-${day.key}-${slot.id}`}
                                        className="rounded-xl p-3 bg-violet-100/90 border-2 border-violet-500 text-violet-950 space-y-1.5"
                                      >
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="inline-flex items-center gap-1 text-[10px] font-black font-mono px-2 py-0.5 rounded bg-white border border-violet-300 text-violet-900">
                                            <Clock size={11} />
                                            {slot.time}
                                          </span>
                                          <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-violet-900">
                                            <CalendarOff size={12} />
                                            {language === "pt" ? "Feriado Extraordinário" : "Extraordinary Holiday"}
                                          </span>
                                        </div>
                                        {cell.topic && (
                                          <p className="text-xs font-bold uppercase text-violet-900">{cell.topic}</p>
                                        )}
                                      </div>
                                    );
                                  }

                                  return (
                                    <div
                                      key={`mob-slot-${day.key}-${slot.id}`}
                                      className={cn(
                                        "rounded-xl p-3 border space-y-2",
                                        isExamCell
                                          ? isNifStudent
                                            ? "bg-white border-2 border-black shadow-[2px_2px_0px_0px_#000000]"
                                            : "bg-rose-50/80 border-2 border-rose-400"
                                          : isExtraClassCell
                                            ? isNifStudent
                                              ? "bg-white border-2 border-black shadow-[2px_2px_0px_0px_#000000]"
                                              : "bg-amber-50/80 border-2 border-amber-400"
                                            : isNifStudent
                                              ? "bg-white border border-black"
                                              : "bg-slate-50 border-slate-200"
                                      )}
                                    >
                                      <div className="flex items-center justify-between gap-2 flex-wrap">
                                        <span
                                          className={cn(
                                            "inline-flex items-center gap-1 text-[11px] font-black font-mono px-2 py-0.5 rounded-lg border",
                                            isNifStudent
                                              ? "bg-white border-black text-black"
                                              : "bg-white border-slate-200 text-slate-800"
                                          )}
                                        >
                                          <Clock size={11} className="shrink-0" />
                                          {slot.time}
                                        </span>
                                        <span
                                          className={cn(
                                            "inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-lg",
                                            isNifStudent
                                              ? "border border-black bg-white text-black"
                                              : isExamCell
                                                ? "bg-rose-100 text-rose-800 border border-rose-300"
                                                : isExtraClassCell
                                                  ? "bg-amber-100 text-amber-900 border border-amber-300"
                                                  : "bg-blue-50 text-blue-700 border border-blue-200"
                                          )}
                                        >
                                          <Layers size={10} />
                                          {moduloLabel}
                                        </span>
                                      </div>

                                      <div className="space-y-1">
                                        <div className="flex items-start gap-1.5 text-neutral-950">
                                          <BookOpen size={13} className="shrink-0 mt-0.5" />
                                          <span className="text-xs sm:text-sm font-black uppercase tracking-tight leading-snug">
                                            {cell.customSubject ||
                                              cellDiscObj?.nome ||
                                              (cell.subjectId === "__extraclasse__"
                                                ? language === "pt"
                                                  ? "EXTRA CLASSE"
                                                  : "EXTRA CLASS"
                                                : cell.modulo === "PROVAS" || cell.modulo === "PROVA"
                                                  ? language === "pt"
                                                    ? "Avaliação / Prova"
                                                    : "Exam / Assessment"
                                                  : "Disciplina")}
                                          </span>
                                        </div>

                                        {(cell.topic || cell.topicId) && (
                                          <div className="flex items-start gap-1.5 text-slate-700 pl-0.5">
                                            <Book size={12} className="shrink-0 mt-0.5 opacity-75" />
                                            <span className="text-[11px] font-bold uppercase tracking-tight leading-snug">
                                              {cell.topic || cellTopicObj?.nome || ""}
                                            </span>
                                          </div>
                                        )}
                                      </div>

                                      <div className="pt-2 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-700">
                                        <span className="inline-flex items-center gap-1 min-w-0">
                                          <User size={12} className="shrink-0" />
                                          <span className="truncate">{instructorLabel}</span>
                                        </span>
                                        <span className="inline-flex items-center gap-1 uppercase text-[10px] font-black text-slate-600 shrink-0">
                                          <MapPin size={11} className="shrink-0" />
                                          {isExtraClassCell
                                            ? language === "pt"
                                              ? "Local: "
                                              : "Location: "
                                            : language === "pt"
                                              ? "Sala: "
                                              : "Room: "}
                                          {cell.room || "N/A"}
                                        </span>
                                      </div>
                                    </div>
                                  );
                                })
                              )}
                            </div>
                          </div>
                        );
                      });
                    })()}
                  </div>
                )}

                <div
                  className={cn(
                    "bg-white rounded-xl sm:rounded-2xl border border-slate-200 overflow-x-auto md:overflow-hidden print:overflow-visible shadow-sm",
                    !isEditMode && mobileViewMode === "cards" ? "hidden md:block print:block" : "block"
                  )}
                >
                  <table className="w-full min-w-[740px] md:min-w-0 print:min-w-0 border-collapse table-fixed">
                    <thead>
                      <tr className="bg-slate-50/50 border-b border-slate-200">
                        <th className="w-24 md:w-32 px-2.5 md:px-3 py-3 md:py-3.5 border-r border-slate-200">
                          <span className="text-[9px] md:text-[10px] font-black text-slate-400 uppercase tracking-widest leading-none">
                            {t.schedule.time}
                          </span>
                        </th>
                        {weekDays.map((day) => {
                          const holiday = isHoliday(day.date);
                          return (
                            <th
                              key={day.key}
                              className={cn(
                                "px-3 py-3 md:py-3.5 border-r border-slate-200 last:border-r-0",
                                holiday ? "bg-neutral-100/50" : "",
                              )}
                            >
                              <div className="flex flex-col gap-0.5">
                                <span
                                  className={cn(
                                    "text-[9px] md:text-[10px] font-black uppercase tracking-wider leading-tight",
                                    holiday
                                      ? "text-neutral-500"
                                      : "text-neutral-900",
                                  )}
                                >
                                  {day.label}
                                </span>
                                <span className="text-[10px] md:text-[11px] font-bold text-neutral-400 leading-tight">
                                  {format(day.date, "dd/MM")}
                                </span>
                              </div>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {(() => {
                        const isClassFilled = (slotId: string) => {
                          return weekDays.some((day) => {
                            const cell = getCellData(slotId, day.key);
                            return !!(
                              cell.subjectId ||
                              cell.customSubject ||
                              cell.instructorId ||
                              cell.customInstructor ||
                              cell.room ||
                              cell.topicId ||
                              cell.topic ||
                              cell.modulo === "PROVAS" ||
                              cell.modulo === "PROVA" ||
                              cell.modulo === "FERIADO_EXTRAORDINARIO"
                            );
                          });
                        };

                        const hasAnyFilledSlot = slots.some(
                          (slot) => slot.type === "class" && isClassFilled(slot.id),
                        );

                        if (!isEditMode && !hasAnyFilledSlot) {
                          return (
                            <tr>
                              <td colSpan={6} className="py-12 px-4 text-center bg-slate-50/50">
                                <div className="flex flex-col items-center justify-center gap-2 max-w-md mx-auto">
                                  <Clock className="w-8 h-8 text-slate-300" />
                                  <span className="text-sm font-black text-slate-700 uppercase tracking-wider">
                                    {language === "pt"
                                      ? "Nenhum horário preenchido para esta semana"
                                      : "No scheduled classes for this week"}
                                  </span>
                                  <p className="text-xs text-slate-400 font-medium">
                                    {language === "pt"
                                      ? "Os horários não preenchidos foram ocultados do detalhe semanal de aulas."
                                      : "Unfilled time slots have been hidden from the weekly class schedule."}
                                  </p>
                                  {profile?.role !== "aluno" &&
                                    profile?.role !== "convidado" &&
                                    !isNifStudent && (
                                      <button
                                        type="button"
                                        onClick={handleToggleEdit}
                                        className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition shadow-sm cursor-pointer"
                                      >
                                        <Edit3 size={14} />
                                        <span>
                                          {language === "pt"
                                            ? "Preencher Horários"
                                            : "Fill Schedule"}
                                        </span>
                                      </button>
                                    )}
                                </div>
                              </td>
                            </tr>
                          );
                        }

                        return slots.map((slot, index) => {
                          const filled =
                            slot.type === "class"
                              ? isClassFilled(slot.id)
                              : false;

                          // When not in edit mode, completely omit unfilled class slots
                          if (!isEditMode && slot.type === "class" && !filled) {
                            return null;
                          }

                          // When not in edit mode, omit intervals that are not between two filled class slots
                          if (!isEditMode && slot.type === "interval") {
                            const prevSlot = slots[index - 1];
                            const nextSlot = slots[index + 1];
                            const prevFilled = prevSlot
                              ? isClassFilled(prevSlot.id)
                              : false;
                            const nextFilled = nextSlot
                              ? isClassFilled(nextSlot.id)
                              : false;
                            if (!prevFilled || !nextFilled) {
                              return null;
                            }
                          }

                          let printClass = "";
                          if (slot.type === "class") {
                            if (!filled) {
                              printClass = "print:hidden no-print";
                            }
                          } else if (slot.type === "interval") {
                            const prevSlot = slots[index - 1];
                            const nextSlot = slots[index + 1];
                            const prevFilled = prevSlot
                              ? isClassFilled(prevSlot.id)
                              : false;
                            const nextFilled = nextSlot
                              ? isClassFilled(nextSlot.id)
                              : false;
                            if (!prevFilled && !nextFilled) {
                              printClass = "print:hidden no-print";
                            }
                          }

                        if (slot.type === "interval") {
                          return (
                            <tr
                              key={slot.id}
                              className={cn(
                                "bg-slate-50/50 border-b border-slate-100",
                                printClass,
                              )}
                            >
                              <td className="px-4 py-1.5 text-center border-r border-slate-200">
                                <span className="text-[9px] font-black text-slate-300 italic">
                                  {slot.time}
                                </span>
                              </td>
                              <td
                                colSpan={5}
                                className="px-4 py-1.5 text-center"
                              >
                                <div className="flex items-center justify-center gap-2 opacity-30">
                                  <Coffee
                                    size={10}
                                    className="text-slate-400"
                                  />
                                  <span className="text-[9px] font-black text-slate-400 uppercase tracking-[0.8em]">
                                    {t.schedule.interval}
                                  </span>
                                </div>
                              </td>
                            </tr>
                          );
                        }

                        return (
                          <tr
                            key={slot.id}
                            className={cn(
                              "border-b border-slate-100 last:border-b-0 print-row",
                              printClass,
                            )}
                          >
                            <td className="px-3 py-4 text-center border-r border-slate-200 bg-slate-50/20">
                              <div className="text-xs font-black text-slate-800 leading-tight">
                                {slot.time}
                              </div>
                            </td>
                            {weekDays.map((day) => {
                              const cell = getCellData(slot.id, day.key);
                              const holiday = isHoliday(day.date);

                              const cellTurmaId =
                                cell.turmaId || selectedTurmaId;
                              const cellTurmaObj = turmas.find(
                                (t) => t.id === cellTurmaId,
                              );
                              const cellCursoObj = cellTurmaObj
                                ? cursos.find(
                                    (c) => c.id === cellTurmaObj.curso_id,
                                  )
                                : undefined;
                              const courseGroup =
                                cellCursoObj?.grupo_responsavel ||
                                cellTurmaObj?.grupo_responsavel;

                              const cellFilteredInstrutores =
                                instrutores.filter((i) => {
                                  if (
                                    cell.instructorId &&
                                    String(i.id) === String(cell.instructorId)
                                  )
                                    return true;
                                  if (!courseGroup) return true;
                                  if (courseGroup === "MAN") {
                                    return (
                                      i.grupo_responsavel === "MAN" ||
                                      i.grupo_responsavel === "AMBOS"
                                    );
                                  }
                                  if (courseGroup === "GAT") {
                                    return (
                                      i.grupo_responsavel === "GAT" ||
                                      i.grupo_responsavel === "AMBOS"
                                    );
                                  }
                                  return true;
                                });

                              const displayInstrutores =
                                cellFilteredInstrutores.length > 0
                                  ? cellFilteredInstrutores
                                  : instrutores;

                              const displayTurmas = selectedCursoId
                                ? turmas.filter(
                                    (tu) => tu.curso_id === selectedCursoId,
                                  )
                                : turmas;

                              const cellTopics = cell.subjectId
                                ? materias.filter(
                                    (m) => m.disciplina_id === cell.subjectId,
                                  )
                                : [];

                              if (holiday) {
                                return (
                                  <td
                                    key={day.key}
                                    className="px-3 py-3 border-r border-slate-100 last:border-r-0 bg-neutral-50"
                                  >
                                    <div className="h-full flex flex-col items-center justify-center opacity-40">
                                      <AlertCircle
                                        size={14}
                                        className="text-neutral-500 mb-1"
                                      />
                                      <span className="text-[8px] font-black text-neutral-600 uppercase tracking-widest">
                                        {holiday.name}
                                      </span>
                                    </div>
                                  </td>
                                );
                              }

                              return (
                                <td
                                  key={day.key}
                                  className="px-2 py-2 md:px-2.5 md:py-2.5 border-r border-slate-100 last:border-r-0"
                                >
                                  {(() => {
                                    const isExtraordinaryHolidayCell =
                                      cell.subjectId === "__feriado_extraordinario__" ||
                                      cell.modulo === "FERIADO_EXTRAORDINARIO";
                                    const isExtraClassCell =
                                      !isExtraordinaryHolidayCell &&
                                      (cell.subjectId === "__extraclasse__" ||
                                        /extra[\s-]*classe/i.test(cell.customSubject || "") ||
                                        /extra[\s-]*classe/i.test(cell.modulo || ""));
                                    const isExamCell =
                                      !isExtraordinaryHolidayCell &&
                                      !isExtraClassCell &&
                                      (cell.modulo === "PROVAS" ||
                                        cell.modulo === "PROVA" ||
                                        (cell.customSubject && /prova|exame/i.test(cell.customSubject)) ||
                                        (cell.topic && /prova|exame/i.test(cell.topic)));
                                    return (
                                  <div
                                    className={cn(
                                      "rounded-xl p-3 h-full flex flex-col transition-all min-h-[105px]",
                                      isExtraordinaryHolidayCell
                                        ? "holiday-extra-cell bg-violet-100/90 border-2 border-violet-500 shadow-sm text-violet-950"
                                        : isEditMode
                                          ? "bg-white border-2 border-dashed border-neutral-300"
                                          : isExamCell
                                            ? isNifStudent
                                              ? "bg-white border-2 border-black shadow-[3px_3px_0px_0px_#000000]"
                                              : "bg-rose-50/80 border-2 border-rose-500 shadow-sm"
                                            : isExtraClassCell
                                              ? isNifStudent
                                                ? "bg-white border-2 border-black shadow-[3px_3px_0px_0px_#000000]"
                                                : "bg-amber-50/80 border-2 border-amber-500 shadow-sm"
                                              : (cell.subjectId || cell.customSubject)
                                                ? "bg-slate-50 border border-slate-200/80 shadow-sm"
                                                : "hover:bg-slate-50/40 border border-transparent",
                                    )}
                                  >
                                    {(() => {
                                      const cellDiscObj = disciplinas.find(
                                        (d) => d.id === cell.subjectId,
                                      );
                                      const cellTopicObj = materias.find(
                                        (m) => m.id === cell.topicId,
                                      );
                                      const currentModulo =
                                        cell.modulo ||
                                        (cellDiscObj?.modulo_index
                                          ? String(cellDiscObj.modulo_index)
                                          : isExtraClassCell
                                            ? ""
                                            : "1");
                                      const moduloLabel =
                                        currentModulo === "PROVAS"
                                          ? language === "pt"
                                            ? "PROVAS"
                                            : "EXAMS"
                                          : !currentModulo && isExtraClassCell
                                            ? language === "pt"
                                              ? "ATIVIDADE"
                                              : "ACTIVITY"
                                            : isNaN(Number(currentModulo))
                                              ? currentModulo
                                              : language === "pt"
                                                ? `Módulo ${currentModulo}`
                                                : `Module ${currentModulo}`;

                                      return isEditMode ? (
                                        isExtraordinaryHolidayCell ? (
                                          <div className="space-y-2 flex flex-col h-full justify-between">
                                            <div className="flex items-start justify-between gap-1">
                                              <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider text-violet-900 bg-violet-200/80 border border-violet-400 px-1.5 py-0.5 rounded">
                                                <CalendarOff size={10} className="shrink-0" />
                                                {language === "pt" ? "Feriado Extraordinário" : "Extraordinary Holiday"}
                                              </span>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  patchCell(slot.id, day.key, {
                                                    subjectId: "",
                                                    modulo: "",
                                                    topic: "",
                                                  })
                                                }
                                                className="text-violet-700 hover:text-violet-950 hover:bg-violet-200/60 rounded px-1 py-0.5 text-[10px] font-black transition cursor-pointer"
                                                title={language === "pt" ? "Remover Feriado Extraordinário" : "Remove Extraordinary Holiday"}
                                              >
                                                ✕
                                              </button>
                                            </div>

                                            <input
                                              type="text"
                                              value={cell.topic || ""}
                                              onChange={(e) =>
                                                updateCell(
                                                  slot.id,
                                                  day.key,
                                                  "topic",
                                                  e.target.value,
                                                )
                                              }
                                              placeholder={
                                                language === "pt"
                                                  ? "Motivo / nome (opcional)"
                                                  : "Reason / name (optional)"
                                              }
                                              className="w-full text-[9px] font-bold text-violet-950 bg-white/80 border border-violet-300 rounded-md px-1.5 py-1 focus:outline-none focus:ring-1 focus:ring-violet-500 placeholder:text-violet-400"
                                            />

                                            <span className="text-[8px] font-bold text-violet-700 uppercase tracking-wide leading-tight">
                                              {language === "pt"
                                                ? "Sem preenchimento de aula"
                                                : "No class fields required"}
                                            </span>
                                          </div>
                                        ) : (
                                        <div className="space-y-1.5 flex flex-col h-full justify-between">
                                          <div className="space-y-1.5">
                                            {/* 1. MÓDULO SELECT */}
                                            <div className="flex items-center gap-1.5 text-blue-600">
                                              <Layers
                                                size={9}
                                                className="shrink-0 text-blue-500"
                                              />
                                              {cell.moduloIsCustom === "true" || (cell.modulo && isNaN(Number(cell.modulo)) && cell.modulo !== "PROVAS") ? (
                                                <div className="flex items-center gap-1 w-full">
                                                  <input
                                                    type="text"
                                                    value={cell.modulo || ""}
                                                    onChange={(e) =>
                                                      updateCell(
                                                        slot.id,
                                                        day.key,
                                                        "modulo",
                                                        e.target.value,
                                                      )
                                                    }
                                                    placeholder={language === "pt" ? "Módulo" : "Module"}
                                                    className="w-full text-[9px] font-black text-blue-600 bg-transparent border-none focus:ring-0 p-0 uppercase"
                                                    autoFocus
                                                  />
                                                  <button
                                                    type="button"
                                                    onClick={() => {
                                                      updateCell(slot.id, day.key, "modulo", "");
                                                      updateCell(slot.id, day.key, "moduloIsCustom", "");
                                                    }}
                                                    className="text-blue-500 hover:text-blue-700 font-bold text-[9px] px-1"
                                                    title="Select"
                                                  >
                                                    ✕
                                                  </button>
                                                </div>
                                              ) : (
                                                <select
                                                  value={cell.modulo || ""}
                                                  onChange={(e) => {
                                                    if (e.target.value === "__custom__") {
                                                      updateCell(slot.id, day.key, "moduloIsCustom", "true");
                                                      updateCell(slot.id, day.key, "modulo", "");
                                                    } else if (e.target.value === "FERIADO_EXTRAORDINARIO") {
                                                      patchCell(slot.id, day.key, {
                                                        subjectId: "__feriado_extraordinario__",
                                                        modulo: "FERIADO_EXTRAORDINARIO",
                                                        moduloIsCustom: "",
                                                        subjectIsCustom: "",
                                                        customSubject: "",
                                                        topicId: "",
                                                        instructorId: "",
                                                        instructorIsCustom: "",
                                                        customInstructor: "",
                                                        room: "",
                                                      });
                                                    } else {
                                                      updateCell(
                                                        slot.id,
                                                        day.key,
                                                        "modulo",
                                                        e.target.value,
                                                      );
                                                      updateCell(slot.id, day.key, "moduloIsCustom", "");
                                                    }
                                                  }}
                                                  className="w-full text-[9px] font-black text-blue-600 bg-transparent border-none focus:ring-0 p-0 cursor-pointer block truncate uppercase"
                                                >
                                                  <option value="">
                                                    {language === "pt"
                                                      ? "Módulo Padrão"
                                                      : "Default Module"}
                                                  </option>
                                                  {Array.from({
                                                    length:
                                                      selectedCurso?.qtd_modulos ||
                                                      4,
                                                  }).map((_, i) => (
                                                    <option
                                                      key={i + 1}
                                                      value={String(i + 1)}
                                                    >
                                                      {language === "pt"
                                                        ? `Módulo ${i + 1}`
                                                        : `Module ${i + 1}`}
                                                    </option>
                                                  ))}
                                                  <option value="PROVAS">
                                                    {language === "pt"
                                                      ? "PROVAS"
                                                      : "EXAMS"}
                                                  </option>
                                                  <option value="FERIADO_EXTRAORDINARIO">
                                                    {language === "pt"
                                                      ? "FERIADO EXTRAORDINÁRIO"
                                                      : "EXTRAORDINARY HOLIDAY"}
                                                  </option>
                                                  <option value="__custom__">
                                                    {language === "pt"
                                                      ? "✍️ Digitar..."
                                                      : "✍️ Custom..."}
                                                  </option>
                                                </select>
                                              )}
                                            </div>

                                            {/* 2. DISCIPLINA SELECT */}
                                            <div className="flex items-center gap-1.5 text-neutral-950">
                                              <BookOpen
                                                size={9}
                                                className="shrink-0 text-neutral-400"
                                              />
                                              {cell.subjectIsCustom === "true" || (cell.customSubject && !cell.subjectId) ? (
                                                <div className="flex items-center gap-1 w-full">
                                                  <input
                                                    type="text"
                                                    value={cell.customSubject || ""}
                                                    onChange={(e) =>
                                                      updateCell(
                                                        slot.id,
                                                        day.key,
                                                        "customSubject",
                                                        e.target.value,
                                                      )
                                                    }
                                                    placeholder={language === "pt" ? "Disciplina" : "Subject"}
                                                    className="w-full text-[9px] font-black text-neutral-950 bg-transparent border-none focus:ring-0 p-0 uppercase"
                                                    autoFocus
                                                  />
                                                  <button
                                                    type="button"
                                                    onClick={() => {
                                                      updateCell(slot.id, day.key, "customSubject", "");
                                                      updateCell(slot.id, day.key, "subjectIsCustom", "");
                                                      updateCell(slot.id, day.key, "subjectId", "");
                                                    }}
                                                    className="text-neutral-500 hover:text-neutral-700 font-bold text-[9px] px-1"
                                                    title="Select"
                                                  >
                                                    ✕
                                                  </button>
                                                </div>
                                              ) : (
                                                <select
                                                  value={cell.subjectId || ""}
                                                  onChange={(e) => {
                                                    if (e.target.value === "__custom__") {
                                                      updateCell(slot.id, day.key, "subjectIsCustom", "true");
                                                      updateCell(slot.id, day.key, "subjectId", "");
                                                      updateCell(slot.id, day.key, "customSubject", "");
                                                    } else if (e.target.value === "__feriado_extraordinario__") {
                                                      patchCell(slot.id, day.key, {
                                                        subjectId: "__feriado_extraordinario__",
                                                        modulo: "FERIADO_EXTRAORDINARIO",
                                                        moduloIsCustom: "",
                                                        subjectIsCustom: "",
                                                        customSubject: "",
                                                        topicId: "",
                                                        instructorId: "",
                                                        instructorIsCustom: "",
                                                        customInstructor: "",
                                                        room: "",
                                                      });
                                                    } else if (e.target.value === "__extraclasse__") {
                                                      updateCell(slot.id, day.key, "subjectId", "__extraclasse__");
                                                      updateCell(slot.id, day.key, "topicId", "");
                                                      updateCell(slot.id, day.key, "subjectIsCustom", "");
                                                      updateCell(slot.id, day.key, "customSubject", "");
                                                    } else {
                                                      updateCell(
                                                        slot.id,
                                                        day.key,
                                                        "subjectId",
                                                        e.target.value,
                                                      );
                                                      updateCell(
                                                        slot.id,
                                                        day.key,
                                                        "topicId",
                                                        "",
                                                      );
                                                      updateCell(
                                                        slot.id,
                                                        day.key,
                                                        "topic",
                                                        "",
                                                      );
                                                      updateCell(
                                                        slot.id,
                                                        day.key,
                                                        "modulo",
                                                        "",
                                                      );
                                                      updateCell(slot.id, day.key, "subjectIsCustom", "");
                                                      updateCell(slot.id, day.key, "customSubject", "");
                                                    }
                                                  }}
                                                  className="w-full text-[9px] font-black text-neutral-950 bg-transparent border-none focus:ring-0 p-0 cursor-pointer block truncate"
                                                >
                                                  <option value="">
                                                    {t.schedule.subject}
                                                  </option>
                                                  <option value="__feriado_extraordinario__">
                                                    {language === "pt"
                                                      ? "FERIADO EXTRAORDINÁRIO"
                                                      : "EXTRAORDINARY HOLIDAY"}
                                                  </option>
                                                  <option value="__extraclasse__">
                                                    {language === "pt"
                                                      ? "EXTRA CLASSE"
                                                      : "EXTRA CLASS"}
                                                  </option>
                                                  {filteredDisciplinas.map(
                                                    (d) => (
                                                      <option
                                                        key={d.id}
                                                        value={d.id}
                                                      >
                                                        {d.nome}
                                                      </option>
                                                    ),
                                                  )}
                                                  <option value="__custom__">
                                                    {language === "pt"
                                                      ? "✍️ Digitar..."
                                                      : "✍️ Custom..."}
                                                  </option>
                                                </select>
                                              )}
                                            </div>

                                            {isExtraClassCell && (
                                              <div className="flex items-center gap-1.5 text-amber-800 bg-amber-50/70 rounded px-1.5 py-0.5 border border-amber-200/80">
                                                <Book
                                                  size={9}
                                                  className="shrink-0 text-amber-600"
                                                />
                                                <input
                                                  type="text"
                                                  value={cell.topic || ""}
                                                  onChange={(e) =>
                                                    updateCell(
                                                      slot.id,
                                                      day.key,
                                                      "topic",
                                                      e.target.value,
                                                    )
                                                  }
                                                  placeholder={
                                                    language === "pt"
                                                      ? "Descrição da atividade (opcional)"
                                                      : "Activity details (optional)"
                                                  }
                                                  className="w-full text-[9px] font-bold text-amber-900 bg-transparent border-none focus:ring-0 p-0 placeholder:text-amber-400"
                                                />
                                              </div>
                                            )}

                                            {/* 4. INSTRUTOR SELECT */}
                                            <div className="flex items-center gap-1.5 text-neutral-500">
                                              <User
                                                size={9}
                                                className="shrink-0 text-slate-400"
                                              />
                                              {cell.instructorIsCustom === "true" || (cell.customInstructor && !cell.instructorId) ? (
                                                <div className="flex items-center gap-1 w-full">
                                                  <input
                                                    type="text"
                                                    value={cell.customInstructor || ""}
                                                    onChange={(e) =>
                                                      updateCell(
                                                        slot.id,
                                                        day.key,
                                                        "customInstructor",
                                                        e.target.value,
                                                      )
                                                    }
                                                    placeholder={language === "pt" ? "Instrutor" : "Instructor"}
                                                    className="w-full text-[9px] font-bold text-slate-600 bg-transparent border-none focus:ring-0 p-0"
                                                    autoFocus
                                                  />
                                                  <button
                                                    type="button"
                                                    onClick={() => {
                                                      updateCell(slot.id, day.key, "customInstructor", "");
                                                      updateCell(slot.id, day.key, "instructorIsCustom", "");
                                                      updateCell(slot.id, day.key, "instructorId", "");
                                                    }}
                                                    className="text-slate-500 hover:text-slate-700 font-bold text-[9px] px-1"
                                                    title="Select"
                                                  >
                                                    ✕
                                                  </button>
                                                </div>
                                              ) : (
                                                <select
                                                  value={cell.instructorId || ""}
                                                  onChange={(e) => {
                                                    if (e.target.value === "__custom__") {
                                                      updateCell(slot.id, day.key, "instructorIsCustom", "true");
                                                      updateCell(slot.id, day.key, "instructorId", "");
                                                      updateCell(slot.id, day.key, "customInstructor", "");
                                                    } else {
                                                      updateCell(
                                                        slot.id,
                                                        day.key,
                                                        "instructorId",
                                                        e.target.value,
                                                      );
                                                      updateCell(slot.id, day.key, "instructorIsCustom", "");
                                                      updateCell(slot.id, day.key, "customInstructor", "");
                                                    }
                                                  }}
                                                  className="w-full text-[9px] font-bold text-slate-600 bg-transparent border-none focus:ring-0 p-0 cursor-pointer block truncate"
                                                >
                                                  <option value="">
                                                    {t.schedule.instructor}
                                                  </option>
                                                  {displayInstrutores.map((i) => (
                                                    <option
                                                      key={i.id}
                                                      value={i.id}
                                                    >
                                                      {i.full_name}
                                                    </option>
                                                  ))}
                                                  <option value="__custom__">
                                                    {language === "pt"
                                                      ? "✍️ Digitar..."
                                                      : "✍️ Custom..."}
                                                  </option>
                                                </select>
                                              )}
                                            </div>
                                          </div>

                                          {/* 5. SALA / LOCAL INPUT */}
                                          <div className={cn(
                                            "flex items-center gap-1.5 pt-1.5 border-t mt-auto",
                                            isExtraClassCell ? "border-amber-300" : "border-slate-100"
                                          )}>
                                            <MapPin
                                              size={9}
                                              className={cn("shrink-0", isExtraClassCell ? "text-amber-600" : "text-slate-400")}
                                            />
                                            <input
                                              value={cell.room || ""}
                                              onChange={(e) =>
                                                updateCell(
                                                  slot.id,
                                                  day.key,
                                                  "room",
                                                  e.target.value,
                                                )
                                              }
                                              placeholder={
                                                isExtraClassCell
                                                  ? (language === "pt" ? "Local da atividade" : "Activity location")
                                                  : "Sala"
                                              }
                                              className={cn(
                                                "w-full text-[9px] font-bold bg-transparent border-none focus:ring-0 p-0 uppercase",
                                                isExtraClassCell
                                                  ? "text-amber-950 placeholder:text-amber-500"
                                                  : "text-slate-500 placeholder:text-slate-200"
                                              )}
                                            />
                                          </div>
                                        </div>
                                        )
                                      ) : isExtraordinaryHolidayCell ? (
                                        <div className="flex-1 flex flex-col items-center justify-center text-center gap-1.5 py-1">
                                          <div className="w-7 h-7 rounded-full bg-violet-200/80 border border-violet-400 flex items-center justify-center text-violet-800">
                                            <CalendarOff size={14} />
                                          </div>
                                          <span className="text-[10px] font-black uppercase tracking-wider text-violet-950 leading-tight">
                                            {language === "pt"
                                              ? "Feriado Extraordinário"
                                              : "Extraordinary Holiday"}
                                          </span>
                                          {cell.topic && (
                                            <span className="text-[9px] font-bold uppercase tracking-tight text-violet-800 line-clamp-2 leading-tight">
                                              {cell.topic}
                                            </span>
                                          )}
                                        </div>
                                      ) : (cell.subjectId || cell.customSubject || cell.modulo === "PROVAS" || cell.modulo === "PROVA") ? (
                                        <div className="space-y-1.5 flex-1 flex flex-col justify-between">
                                          <div className="space-y-1.5">
                                            {/* 1. MÓDULO */}
                                            <div className={cn("flex items-center gap-1.5", isNifStudent ? "text-black" : isExamCell ? "text-rose-700" : isExtraClassCell ? "text-amber-800" : "text-blue-600")}>
                                              <Layers
                                                size={10}
                                                className="shrink-0"
                                              />
                                              <span className={cn(
                                                "text-[9px] font-black uppercase tracking-wider leading-none",
                                                isExamCell && (isNifStudent ? "border border-black px-1.5 py-0.5 rounded" : "bg-rose-100 border border-rose-300 px-1.5 py-0.5 rounded"),
                                                isExtraClassCell && (isNifStudent ? "border border-black px-1.5 py-0.5 rounded" : "bg-amber-100 border border-amber-300 px-1.5 py-0.5 rounded")
                                              )}>
                                                {moduloLabel}
                                              </span>
                                            </div>

                                            {/* 2. DISCIPLINA */}
                                            <div className={cn("flex items-center gap-1.5", isNifStudent ? "text-black" : "text-neutral-950")}>
                                              <BookOpen
                                                size={10}
                                                className="shrink-0"
                                              />
                                              <span className="text-[11px] font-black leading-tight uppercase tracking-tight">
                                                {cell.customSubject ||
                                                  cellDiscObj?.nome ||
                                                  (cell.subjectId === "__extraclasse__"
                                                    ? (language === "pt" ? "EXTRA CLASSE" : "EXTRA CLASS")
                                                    : cell.modulo === "PROVAS" || cell.modulo === "PROVA"
                                                      ? (language === "pt" ? "Avaliação / Prova" : "Exam / Assessment")
                                                      : "Disciplina")}
                                              </span>
                                            </div>

                                            {/* 3. TÓPICO */}
                                            {(cell.topic || cell.topicId) && (
                                              <div className={cn("flex items-start gap-1.5 pl-0.5", isNifStudent ? "text-black" : "text-slate-600")}>
                                                <Book
                                                  size={10}
                                                  className={cn("shrink-0 mt-0.5", isNifStudent ? "text-black" : "text-slate-400")}
                                                />
                                                <span className={cn("text-[10px] font-bold leading-tight uppercase tracking-tight line-clamp-2", isNifStudent ? "text-black" : "text-slate-600")}>
                                                  {cell.topic ||
                                                    cellTopicObj?.nome ||
                                                    ""}
                                                </span>
                                              </div>
                                            )}

                                            {/* 4. INSTRUTOR */}
                                            <div className={cn("flex items-center gap-1.5", isNifStudent ? "text-black" : "text-neutral-500")}>
                                              <User
                                                size={10}
                                                className="shrink-0"
                                              />
                                              <span className="text-[10px] font-bold leading-none">
                                                {(() => {
                                                  const custom = (cell.customInstructor || "").trim();
                                                  if (custom) return custom;
                                                  const found = instrutores.find(
                                                    (i) => i.id === cell.instructorId,
                                                  )?.full_name;
                                                  if (found) return found;
                                                  const rawId = String(cell.instructorId || "").trim();
                                                  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawId);
                                                  return (!isUuid && rawId) || (selectedTurma?.instrutor || "").trim() || "Instrutor";
                                                })()}
                                              </span>
                                            </div>
                                          </div>

                                          {/* 5. SALA / LOCAL */}
                                          <div className="pt-1.5 flex flex-col gap-1 border-t border-slate-200 mt-auto">
                                            <div className={cn("flex items-center gap-1.5", isNifStudent ? "text-black" : isExtraClassCell ? "text-amber-900" : "text-neutral-400")}>
                                              <MapPin size={10} />
                                              <span className="text-[9px] font-black uppercase tracking-tight leading-none">
                                                {isExtraClassCell
                                                  ? (language === "pt" ? "Local: " : "Location: ")
                                                  : (language === "pt" ? "Sala: " : "Room: ")}
                                                {cell.room || "N/A"}
                                              </span>
                                            </div>
                                          </div>
                                        </div>
                                      ) : (
                                        <div className="flex-1 flex items-center justify-center opacity-10">
                                          <Shield size={16} />
                                        </div>
                                      );
                                    })()}
                                  </div>
                                    );
                                  })()}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      });
                    })()}
                    </tbody>
                  </table>
                </div>

                {/* Coordinator Signature Panel (Print Only) - Aligned to the Right Margin */}
                <div className="hidden print:flex px-6 py-3 md:px-8 md:py-3 bg-white flex-col items-end justify-end border-t border-slate-200 print-signature-block print-avoid-break break-inside-avoid">
                  <div className="flex flex-col items-center text-center min-w-[260px] md:min-w-[320px] max-w-[480px]">
                    {/* Linha de Assinatura */}
                    <div className="w-full min-w-[240px] md:min-w-[280px] border-b-2 border-slate-800 h-5 mb-1 signature-line print:border-black"></div>

                    {signatureName.trim() && !isBlockedLegacySignature(signatureName) ? (
                      <span className="text-xs md:text-sm font-bold text-slate-900 leading-tight text-center w-full whitespace-nowrap">
                        {signatureName.trim()}
                      </span>
                    ) : null}

                    {signatureRank.trim() && !isBlockedLegacySignature(signatureRank) ? (
                      <span className="text-[10px] md:text-xs font-bold text-slate-900 leading-tight text-center mt-0.5 w-full whitespace-nowrap">
                        {signatureRank.trim()}
                      </span>
                    ) : null}

                    <span className="text-[10px] md:text-xs font-bold text-slate-900 leading-tight text-center mt-0.5 w-full whitespace-nowrap">
                      {(signatureRole.trim() && !isBlockedLegacySignature(signatureRole)
                        ? signatureRole.trim()
                        : "") ||
                        (language === "pt"
                          ? "Coordenador de Cursos"
                          : "Course Coordinator")}
                    </span>
                  </div>
                </div>

                {/* Footer */}
                <div className="px-6 py-3 md:px-8 md:py-3 bg-white flex items-center justify-between print-header print-header-bottom border-t border-slate-200 print-avoid-break break-inside-avoid">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-center">
                      <Shield size={16} className="text-slate-700" />
                    </div>
                    <div>
                      <p className="text-[8px] font-black text-slate-400 uppercase tracking-widest leading-tight">
                        {t.schedule.footerVersion}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest leading-tight">
                      {t.schedule.footerDocGenerated}
                    </p>
                    <p className="text-xs font-black text-slate-800 leading-tight mt-0.5">
                      {format(new Date(), "dd/MM/yyyy • HH:mm")}
                    </p>
                  </div>
                </div>{" "}
              </div>
            </div>
          </motion.div>
        ) : (
          <div className="py-32 flex flex-col items-center justify-center bg-white rounded-[4rem] border border-slate-100 shadow-sm">
            <div className="w-24 h-24 bg-slate-50 rounded-full flex items-center justify-center mb-8 text-slate-200">
              <Calendar size={48} strokeWidth={1} />
            </div>
            <h3 className="text-xl font-black text-slate-800 uppercase tracking-tight mb-2">
              Selecione uma Turma
            </h3>
            <p className="text-slate-400 text-sm font-medium">
              Use os filtros acima para carregar o quadro de horários.
            </p>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
