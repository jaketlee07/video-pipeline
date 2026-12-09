// PROTOTYPES: scenes being tried out, bundled on their own (this entry point), so
// nothing here reaches a video until it's moved into remotion/scenes/.
import { Composition, registerRoot } from "remotion";
import { Rise } from "./Rise.jsx";

const Prototypes = () => (
  <Composition
    id="Rise"
    component={Rise}
    durationInFrames={240}
    fps={30}
    width={1920}
    height={1080}
    defaultProps={{
      before: { src: "before.jpg", year: 2013 },
      after: { src: "after.jpg", year: 2025 },
      site: { x0: 0.25, x1: 0.75, y0: 0.331, y1: 0.669 },
      was: "Randall Park Mall",
      label: "Amazon Fulfillment Center",
      sublabel: "North Randall, Ohio",
    }}
  />
);

registerRoot(Prototypes);
