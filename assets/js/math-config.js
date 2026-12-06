// Only the TeX parser interprets equations. Markdown and TeX have separate escaping rules.
window.MathJax = {
  loader: { load: ["ui/safe", "[tex]/begingroup", "[tex]/tagformat"] },
  startup: { typeset: false },
  tex: {
    inlineMath: [["\\(", "\\)"], ["$", "$"]],
    displayMath: [["\\[", "\\]"], ["$$", "$$"]],
    processEscapes: true,
    processEnvironments: true,
    processRefs: true,
    tags: "ams",
    packages: { "[-]": ["require", "autoload"], "[+]": ["begingroup", "tagformat"] },
    macros: {
      N: "\\mathbb{N}", Z: "\\mathbb{Z}", Q: "\\mathbb{Q}", R: "\\mathbb{R}", C: "\\mathbb{C}",
      NN: "\\mathbb{N}", ZZ: "\\mathbb{Z}", QQ: "\\mathbb{Q}", RR: "\\mathbb{R}", CC: "\\mathbb{C}",
      E: "\\mathbb{E}", P: "\\mathbb{P}", Var: "\\operatorname{Var}", Cov: "\\operatorname{Cov}",
      argmax: "\\operatorname*{arg\\,max}", argmin: "\\operatorname*{arg\\,min}",
      norm: ["\\left\\lVert #1 \\right\\rVert", 1], abs: ["\\left\\lvert #1 \\right\\rvert", 1]
    }
  },
  output: { displayOverflow: "scroll" },
  options: {
    ignoreHtmlClass: "tex2jax_ignore|math-markdown",
    processHtmlClass: "tex2jax_process|site-tex",
    safeOptions: { safeProtocols: { file: false } }
  }
};
