package outline

import "testing"

func TestOutlineGoAndOthers(t *testing.T) {
	g := Of("a.go", "package a\n\ntype T struct{}\n\nfunc (t *T) M() {}\n\nfunc F() {}\n\nconst C = 1\n")
	want := []string{"T", "T.M", "F", "C"}
	if len(g) != len(want) {
		t.Fatalf("%+v", g)
	}
	for i, d := range g {
		if d.Name != want[i] {
			t.Fatalf("%d: %+v", i, d)
		}
	}
	for path, src := range map[string]string{
		"a.py":   "class A:\n    def m(self):\n        pass\n",
		"a.ts":   "export function f() {}\nexport class B {}\n",
		"a.rs":   "pub fn greet() {}\nstruct S;\n",
		"a.c":    "int main(void) {\n  if (x) {}\n}\n",
		"A.java": "public class A {\n  public static void main(String[] a) {}\n}\n",
	} {
		if len(Of(path, src)) < 1 {
			t.Errorf("%s: nothing found", path)
		}
	}
	if d := Of("a.c", "int main(void) {\n  if (x) {}\n}\n"); len(d) != 1 || d[0].Name != "main" {
		t.Fatalf("%+v", d)
	}
}

func TestMarkdownOutlineIsItsHeadings(t *testing.T) {
	doc := "# Title\n\nIntro with `code`.\n\n## Install *now*\n\n```sh\n# not a heading\n```\n\nUnderlined\n==========\n\nSecond\n------\n\n- item\n---\n\n### [Linked](docs/x.md) part ###\n"
	got := Of("README.md", doc)
	want := []Definition{
		{Name: "Title", Kind: "h1", Line: 1},
		{Name: "Install now", Kind: "h2", Line: 5},
		{Name: "Underlined", Kind: "h1", Line: 11},
		{Name: "Second", Kind: "h2", Line: 14},
		{Name: "Linked part", Kind: "h3", Line: 20},
	}
	if len(got) != len(want) {
		t.Fatalf("%+v", got)
	}
	for i, w := range want {
		if got[i].Name != w.Name || got[i].Kind != w.Kind || got[i].Line != w.Line {
			t.Fatalf("heading %d: %+v, want %+v", i, got[i], w)
		}
	}
}
