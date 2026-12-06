import { useState } from "react";

// The report being written. Lives in App so it survives switching tabs.
export default function useReportDraft() {
  const [photo, setPhoto] = useState(null);
  const [hazardType, setHazardType] = useState("stairs");
  const [severity, setSeverity] = useState(3);
  const [description, setDescription] = useState("");
  const [expiry, setExpiry] = useState(null);
  const [assessment, setAssessment] = useState(null);
  const [reportLocation, setReportLocation] = useState(null);
  const [clearWidth, setClearWidth] = useState("");
  const [pathClosed, setPathClosed] = useState(false);

  return {
    photo,
    setPhoto,
    hazardType,
    setHazardType,
    severity,
    setSeverity,
    description,
    setDescription,
    expiry,
    setExpiry,
    assessment,
    setAssessment,
    reportLocation,
    setReportLocation,
    clearWidth,
    setClearWidth,
    pathClosed,
    setPathClosed,
  };
}
