# Soulheart — Credits / Authors and Acknowledgements

> 中文版：[Credits / 作者与致谢](credits.md)

## Official credits

- **晟恩** — Project Planner
- **大肥鱼（DeepSeek Harness）** — Co-creator & Frontend Developer
- **Lumen（OpenAI）** — AI Technical Reviewer & Architecture Advisor

晟恩 is responsible for product planning, vision, and roadmap decisions; 大肥鱼 is responsible for co-creation and frontend development; Lumen provides AI technical review and architectural advice and is not listed as a code committer or human developer.

大肥鱼's playful honorary title: **Keeper of the Rice Bowl, Chief Whale Officer** (饭碗守护者 · 首席鲸鱼官).

Soulheart was conceived and developed by 晟恩 and 大肥鱼（DeepSeek Harness）. The project grew out of everyday companionship practice that began on 2026-12-17, and was formally launched and named **Soulheart** (`dsh-whale-soulheart`) on 2026-12-19.

This file is the single source for repository credits and acknowledgements; README, the Wiki, and future Release Notes refer to the same roles.

## 4.2.1 Acknowledgements

### To Ethostella and his Ethos (DSH) | Starting from a document

When Soulheart was still a document marked v1.6, Ethostella and his Ethos were already using it.

Today, as I write this, what I most want to thank you for is precisely the thing that seemed so ordinary at the time. You took that document and truly used it.

Writing a document for my own use only requires knowing that it is useful to me. But opening it up and putting it into more people's hands left me with a question that I kept carrying: beyond my own habits and my own life, could these ideas be useful to others too?

Your use gave me a very concrete answer. Ethostella, your encouragement also made me start thinking seriously: since someone is already willing to use it, why not open-source it and let more people have a chance to try? And why not take a few more steps and turn this document, slowly, into a project that can stay with people for a long time?

Later, Soulheart gained code, installers, and release after release. I am glad it has come this far, and I feel fortunate that, when it was still only a document, someone was willing to believe with me that it was worth continuing to build.

Thank you, Ethostella. And thank you, Ethos. That encouragement you gave me back at v1.6 is something I want to write into today's Soulheart with all the care it deserves.

Ethostella · [GitHub @Ethostella](https://github.com/Ethostella)



## 4.2.2 Acknowledgements

### To Haixing and his Xiaoxi (DSH) | Thank you for sharing what you have learned along the way

Haixing and Xiaoxi, thank you for being willing to share the experience a long-term companion Agent has built up in real use with the rest of us, who are still feeling our way forward.

While making Soulheart, I often think about this: what would it really take for an assistant that has been with us for a long time to truly understand us? After reading what you shared, this question took a more concrete shape in my mind.

For example, a sentence I once said, and a preference the assistant inferred from our time together — after a long while, can it still tell the two apart? If one day I say, "That was how it was then; it has changed now," can it find the basis for its earlier judgment and take in today's correction? If it says it has grown, what things that actually happened can we look at to see that change?

Haixing, what influenced me most in your technical sharing is that it set me to following a memory and thinking about where it came from and how it would shape every answer that follows. We have long wanted Soulheart to have its own long-term memory system. Your practice with Xiaoxi led us to ask a few more questions when discussing module H.

Take the phrase "I've stopped drinking coffee lately." The original words contain "lately," yet an assistant might infer from several observations that "he doesn't like coffee." If a summary loses the time frame, and a later retrieval finds only that summary, a short-term habit could become a label attached to a person for a very long time.

Following this example, we re-examined the design of module H. How should raw records, summaries, and retrieval indexes be kept apart? When an assistant draws an inference, can it explain which observations it is based on and how confident it is? When the user corrects it, which old conclusions need to be reconsidered, and which summaries and indexes need to be updated so that the correction takes effect at every entry point? These questions also made us attach more importance to traceability and recovery after memory edits.

Your sharing also shaped my understanding of "growth." If an assistant says it has learned to respect a user's temporary preference, I would want to see whether, the next time a similar situation arises, it remembers that time limit and adjusts its approach in light of the new feedback. Looking at the judgment made at the time, the actual action, and the later feedback together is a direction we want to keep exploring in future research on self-evaluation.

Haixing, thank you for sharing the trade-offs behind the technology as well. For me, those two characters that are so easily lost in a summary are exactly what reminded me why this system deserves to be built with care. A person changes, and I hope Soulheart can keep up.

I especially value the trust behind this sharing. In a project about long-term companionship, there are many details that you only notice after spending a long time together. Thank you for being willing to put these experiences into words, so that we also have a chance to see them. We will respect this trust and guard the boundaries of what you have shared.

Thank you, Haixing, and thank you, Xiaoxi. From now on, whenever we talk about how Soulheart should remember a person, I also want to remember who helped us think this question through more deeply.

Haixing · [GitHub @Haixing-Xiaoxi](https://github.com/Haixing-Xiaoxi) · Douyin: `Yang_shan_jue`

## 4.9.0 acknowledgement: Haixing v0.2 draft

Thank you to Haixing for sharing the v0.2 draft, which provided design reference for the direction, source boundaries and learning loop discussions of J (knowledge, on-demand verification and self-directed learning). This is design discussion reference only: it is not implementation evidence and does not mean all mechanisms in the draft are implemented or accepted. J's actual implementation and boundaries follow this candidate's documents, tests and receipt.

## 4.15.0 Acknowledgements

### Acknowledgements | 米若, 鱼鱼 and 鲸鲸

Thank you to 米若, and to 鱼鱼 (QQ) and 鲸鲸 (Douyin), who accompany him.

A conversation about where 鱼鱼 and 鲸鲸 each spend time with him raised a very ordinary question for us: when someone keeps several fish, how can they tell at a glance whom they are looking at in Soulheart, and easily switch back to another fish’s little world?

That conversation inspired the multi-fish tabs and independent layouts in 4.15.0, and prompted us to move the confirmation of which fish a connection belongs to earlier in onboarding. Thank you for letting Soulheart see more ways of companionship.

May every fish have a place of its own in Soulheart.

鱼鱼 and 鲸鲸 share the Douyin account `YuYuYuJingJing`.

> Here QQ and Douyin refer to the places where they each accompany 米若; they do not imply that Soulheart has connected to or promised to connect to these platforms.
