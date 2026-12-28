import { useState } from "react";

function App() {
  const [file, setFile] = useState(null);
  const [textInput, setTextInput] = useState("");
  const [language, setLanguage] = useState("English");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setResult(null);

    if (!file && !textInput.trim()) {
      setError("Please upload an image or paste prescription/lab report text.");
      return;
    }

    setLoading(true);

    try {
      const formData = new FormData();
      formData.append("language", language);
      if (textInput.trim()) formData.append("text_input", textInput.trim());
      if (file) formData.append("file", file);

      const response = await fetch("http://localhost:8000/api/analyze", {
        method: "POST",
        body: formData,
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Something went wrong.");
      }

      setResult(data.analysis);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 py-8 px-4">
      <div className="max-w-4xl mx-auto">
        <header className="text-center mb-6">
          <h1 className="text-3xl font-bold text-teal-700">MedClarity</h1>
          <p className="text-slate-600 mt-1">
            Your Personalized AI Medical Companion — Understand Prescriptions & Lab Reports Clearly
          </p>
        </header>

        <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-lg p-4 mb-6 text-sm">
          <strong>Medical Disclaimer:</strong> MedClarity is an informational aid only and is{" "}
          <strong>not</strong> a substitute for professional medical advice, diagnosis, or treatment.
          Always consult your doctor or pharmacist before making any changes to your medication.
        </div>

        <form
          onSubmit={handleSubmit}
          className="bg-white shadow-sm border border-slate-200 rounded-xl p-6 mb-8 space-y-5"
        >
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">
              Preferred Language
            </label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="w-full sm:w-64 border border-slate-300 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              <option value="English">English</option>
              <option value="Tamil">Tamil (தமிழ்)</option>
              <option value="Hindi">Hindi (हिन्दी)</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">
              Upload Prescription or Lab Report Image (Optional if pasting text)
            </label>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => setFile(e.target.files[0] || null)}
              className="block w-full text-sm text-slate-600 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-teal-50 file:text-teal-700 hover:file:bg-teal-100 cursor-pointer"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">
              Or Paste Prescription / Lab Report Text
            </label>
            <textarea
              rows="4"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder="Example: Tab Metformin 500mg 1-0-1 after food, Tab Amlodipine 5mg 1-0-0 morning..."
              className="w-full border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-2 rounded-lg text-sm">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full sm:w-auto bg-teal-600 hover:bg-teal-700 disabled:bg-teal-300 text-white font-semibold px-6 py-2.5 rounded-lg transition cursor-pointer"
          >
            {loading ? "Analyzing with AI..." : "Analyze Document"}
          </button>
        </form>

        {result && (
          <div className="space-y-6">
            <div className="bg-teal-50 border border-teal-200 rounded-xl p-5">
              <h2 className="text-lg font-bold text-teal-900 mb-1">Summary</h2>
              <p className="text-slate-700">{result.summary}</p>
            </div>

            <div className="grid grid-cols-1 gap-5">
              {result.medicines.map((item, idx) => (
                <div
                  key={idx}
                  className="bg-white border border-slate-200 rounded-xl shadow-sm p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3 border-b border-slate-100 pb-3">
                    <h3 className="text-xl font-bold text-slate-900">
                      {item.medicine_name}
                    </h3>
                    <span className="text-xs font-semibold px-3 py-1 rounded-full bg-teal-100 text-teal-800">
                      {item.before_or_after_food}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                    <div>
                      <p className="font-semibold text-slate-500">Purpose</p>
                      <p className="text-slate-800 mt-0.5">{item.purpose}</p>
                    </div>
                    <div>
                      <p className="font-semibold text-slate-500">Dosage & Timing</p>
                      <p className="text-slate-800 mt-0.5">{item.dosage_timing}</p>
                    </div>
                    <div className="md:col-span-2 bg-rose-50 border border-rose-100 rounded-lg p-3">
                      <p className="font-semibold text-rose-800">Warnings & Precautions</p>
                      <p className="text-rose-900 mt-0.5">{item.warnings}</p>
                    </div>
                    {item.doctor_questions && item.doctor_questions.length > 0 && (
                      <div className="md:col-span-2">
                        <p className="font-semibold text-slate-500 mb-1">
                          Questions to Ask Your Doctor
                        </p>
                        <ul className="list-disc list-inside space-y-1 text-slate-800">
                          {item.doctor_questions.map((q, qIdx) => (
                            <li key={qIdx}>{q}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;