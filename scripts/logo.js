    (function () {
      const fullLogo = 'assets/logo-visnam-full.png';
      document.querySelectorAll('.login-logo img').forEach(img => {
        img.src = fullLogo;
        img.alt = 'Kỹ thuật Visnam';
        img.removeAttribute('style');
      });
      document.querySelectorAll('.hdr-logo img').forEach(img => {
        img.src = 'assets/logo-visnam-mark.png';
        img.alt = 'Biểu tượng Kỹ thuật Visnam';
        img.removeAttribute('style');
      });
      document.querySelectorAll('.load-logo img').forEach(img => {
        img.src = fullLogo;
        img.alt = 'Kỹ thuật Visnam';
        img.removeAttribute('style');
      });
      document.querySelectorAll('link[rel="icon"],link[rel="apple-touch-icon"]').forEach(link => {
        link.href = 'assets/favicon-visnam-round.png';
      });
    })();
