    function renderAll() {
      populateStaffSelectors();
      renderDashboard();
      renderWorkLog();
      renderAttendance();
      renderPortal();
      renderAudit();
      if (window.lucide) lucide.createIcons();
    }

    window.addEventListener('keydown', e => { if (e.key === 'Escape') closeBrandingDrawer(); });
    window.addEventListener('DOMContentLoaded', () => {
      const dateInput = document.getElementById('f-date');
      if (dateInput) dateInput.value = localISO();
      const dz = document.getElementById('csv-dropzone');
      const fi = document.getElementById('csv-file-input');
      if (dz && fi) {
        dz.addEventListener('click', () => fi.click());
        dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('border-emerald-500'); });
        dz.addEventListener('dragleave', () => dz.classList.remove('border-emerald-500'));
        dz.addEventListener('drop', e => { e.preventDefault(); dz.classList.remove('border-emerald-500'); if (e.dataTransfer.files[0]) handleUploadedTasksheetFile(e.dataTransfer.files[0]); });
        fi.addEventListener('change', e => { if (e.target.files[0]) handleUploadedTasksheetFile(e.target.files[0]); });
      }
      migrate(); applyBranding();
      renderAll();
    });
  