import Effects from "@/components/Effects";
import Header from "@/components/Header";
import Hero from "@/components/Hero";
import Footer from "@/components/Footer";
import { Faq, FinalCta, HowItWorks, Journey, Pricing, Problems, Stats, Tools, Trial } from "@/components/Sections";

export default function Home() {
  return (
    <>
      <Effects />
      <Header />
      <main id="top">
        <Hero />
        <Stats />
        <Journey />
        <Problems />
        <Tools />
        <HowItWorks />
        <Trial />
        <Pricing />
        <Faq />
        <FinalCta />
      </main>
      <Footer />
    </>
  );
}
