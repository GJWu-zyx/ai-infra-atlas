import type { RoadmapWeek } from "../types";

export const ROADMAP: RoadmapWeek[] = [
  {
    id: "week-1",
    week: "W01",
    title: "地基：先把账算对",
    subtitle: "Transformer → Attention / RoPE → GPU / CUDA → Roofline → 显存",
    theme: "性能直觉",
    outcome:
      "看到任意模型和卡型，都能先画推理链路、判断计算受限还是带宽受限，并独立算出权重、KV Cache、训练状态与激活的显存数量级。",
    chapters: [
      {
        id: "inference-shape",
        index: "1.1",
        title: "Transformer 推理链路与张量形状",
        minutes: 18,
        level: "基础",
        summary:
          "LLM 推理的主干只有三件事：把 token 变成隐藏状态、用 Attention 在上下文间交换信息、用 MLP 做逐 token 的非线性变换。Prefill 与 Decode 的差别不在数学公式，而在每一步喂进去多少 token。",
        readings: [
          {
            heading: "从 token 到一句话：一层 Decoder 做了什么",
            body:
              "输入通常写成 [B, S]，B 是并行序列数，S 是当前处理的 token 数，隐藏维度为 H。投影得到 Q/K/V 后，每个 head 的最后一维是 d_head，通常会满足 H = H_q × d_head。Attention 先算 QKᵀ / √d_head，加 causal mask 和 softmax，再乘 V；随后经过输出投影、残差、RMSNorm/LayerNorm 和 MLP。传统两层 FFN 的中间维常约为 4H；标准 SwiGLU 使用三条矩阵并常把中间维调为约 8/3H（对齐后，Llama 的 11008/4096≈2.69H）。最后按词表维 V 输出 logits。",
            bullets: [
              "MHA：Q 有 H_q 个 head，K/V 也各有 H_q 个 head。",
              "GQA：多个 Q head 共享一组 K/V head，KV Cache 随 H_kv 缩小。",
              "残差与归一化不改变形状；真正改变“容量账本”的是 Attention 的 KV 历史和 MLP 权重。",
            ],
          },
          {
            heading: "Prefill 与 Decode 如何共用同一套参数",
            body:
              "Prefill 一次把 S 个 prompt token 送进模型，矩阵乘的形状里带 S，因此 GPU 算力利用率高；同时把所有层的 K/V 写入缓存。Decode 每轮只输入最新 1 个 token，但每一层都要读取历史 K/V，再把当前 K/V 追加到缓存。参数完全相同，变化的是 M 维：Prefill 的 M=S，Decode 的 M=1。",
            bullets: [
              "Attention 中 QKᵀ 的显式形状约为 [B, H_q, S, S]；FlashAttention 会避免把它整体写回 HBM。",
              "生成第 t 个 token 时，当前 token 的 K/V 也必须进入缓存，供后续 token 使用。",
              "采样发生在最后一层 logits 之后；temperature、top-p、top-k 只改变下一个 token 的分布，不改变模型主干。",
            ],
          },
        ],
        formula: {
          label: "最常用的形状账本",
          expression:
            "Q ∈ R^(B×H_q×S×d_head)　K,V ∈ R^(B×H_kv×S×d_head)",
          note:
            "Prefill 的 S 是 prompt 长度；Decode 的当前步 S=1，但 Attention 仍会读取与历史总长度相关的 K/V。",
        },
        table: {
          title: "Prefill 与 Decode 的第一层区别",
          headers: ["阶段", "Prefill", "Decode"],
          rows: [
            ["每步 token 数", "S 个 prompt token 并行", "通常 1 个新 token"],
            ["主要瓶颈", "大矩阵乘，偏 compute-bound", "反复读权重与 KV，偏 memory-bound"],
            ["核心指标", "TTFT：首 token 延迟", "TPOT / ITL：相邻 token 间隔"],
            ["可优化点", "融合、分块 Prefill、算力并行", "批处理、KV 压缩、权重低比特、投机解码"],
          ],
        },
        interview: {
          question: "为什么 GQA 主要降低推理成本，而不是简单把模型参数变小？",
          answer:
            "GQA 不共享 Q 投影，也不直接删除 MLP；它让多个 Q head 共享一组 K/V head，因此每层需要投影和缓存的 K/V 张量变少。权重参数会略降，但最关键的收益是每 token 的 KV Cache 显存与 Decode 读取字节数按 H_q / H_kv 缩小，从而允许更高并发。",
        },
        pitfall:
          "不要把 H_q 和 H_kv 混用：算 Attention 计算量常用 Q head，算 KV Cache 必须用 KV head。另一个误区是认为 Decode 只读新 token，实际上每层都要读取历史 KV。",
        takeaway:
          "先固定 Q/K/V 和 KV Cache 的形状，再谈优化；后面所有 PagedAttention、GQA、量化与 PD 分离都建立在这张形状图上。",
        sourceIds: ["llm-notes", "infra-why", "vllm-docs"],
      },
      {
        id: "gpu-execution",
        index: "1.2",
        title: "GPU 执行模型、访存与 Occupancy",
        minutes: 22,
        level: "核心",
        summary:
          "GPU 的吞吐不是来自单个线程更快，而是来自大量线程同时发出独立工作，用并行度隐藏 HBM 与指令延迟。CUDA 优化的主线因此是：让正确的工作落在正确的线程上，再让数据以硬件喜欢的方式流动。",
        readings: [
          {
            heading: "Grid、Block、Warp 与 SM",
            body:
              "一次 kernel launch 创建 Grid，Grid 由 Block 组成，Block 内的线程以 32 个为一组形成 Warp。Block 被分配到 SM 上执行，同一 Block 的线程可共享 shared memory 并做块内同步；不同 Block 之间不应假设执行先后。Warp 是 SIMT 调度的基本单位，同一 Warp 的线程最好走相同控制流，否则条件分支会把路径串行化。",
            bullets: [
              "线程数不是越多越好：驻留 Warp 数受寄存器、shared memory、Block 大小与 SM 上限共同约束。",
              "Warp divergence 的本质是有效 lane 减少；可通过重排数据、把条件提到更粗粒度或分成专用路径缓解。",
              "Block 内同步只能保护 Block 内共享状态；跨 Block 归约通常要拆成两个 kernel 或使用原子操作。",
            ],
          },
          {
            heading: "内存层次决定算子能跑多快",
            body:
              "寄存器离计算单元最近、容量最小；shared memory 由 Block 显式管理；L1/L2 自动缓存；global memory 最终落到 HBM，容量大但延迟高、带宽有限。Global memory 访问由 Warp 合并成尽量少的 32B sector / 128B 事务，连续线程访问连续地址通常最高效。Shared memory 分成 32 个 bank，同一 Warp 访问同一 bank 的不同地址会产生冲突，而访问同一地址可以广播。",
            bullets: [
              "Occupancy 是活跃 Warp 占理论上限的比例，用来隐藏延迟，不是越高越好；更高 Occupancy 可能伴随寄存器 spill。",
              "Memory-bound kernel 优先看事务数、有效带宽、访存模式；compute-bound kernel 更看 FLOP 利用率、指令组合与 Tensor Core。",
              "判断 kernel 不能只看理论 FLOPs；Nsight Compute 的 achieved occupancy、stall reasons、sector 数和内存吞吐才是证据。",
            ],
          },
        ],
        table: {
          title: "CUDA 内存层次速查",
          headers: ["层级", "作用域 / 特点", "面试关注点"],
          rows: [
            ["Register", "线程私有，速度最快；数量限制 Occupancy", "寄存器压力、spill、thread coarsening"],
            ["Shared Memory", "Block 内共享，软件管理；32 banks", "tile 复用、bank conflict、同步"],
            ["L1 / L2 Cache", "硬件缓存，跨 warp / SM 复用", "局部性、Cache 命中率、容量"],
            ["Global / HBM", "全 GPU 可见，容量大、延迟高", "合并访存、sector 数、有效带宽"],
          ],
        },
        interview: {
          question: "同一个 kernel 的 Occupancy 从 35% 提到 70%，为什么性能可能下降？",
          answer:
            "寄存器或 shared memory 配额的改变可能让编译器减少每线程寄存器，产生更多 spill，或降低单线程指令级并行与 tile 大小。更高 Occupancy 只提供更多隐藏延迟的机会，不保证每个 Warp 做同样多有效工作；最终要看指令数、访存事务、stall 与端到端吞吐。",
        },
        pitfall:
          "不要把 Block 当硬件调度最小单位，也不要把 shared memory 冲突与 global memory 未合并混成一件事。前者是 bank，后者是 memory transaction。",
        takeaway:
          "写 CUDA 时先保证正确性和合并访存，再用 shared/register tile 提高复用，最后才用 profiler 调整 Occupancy。",
        sourceIds: ["cuda-guide", "leetcuda", "aiinfraguide"],
      },
      {
        id: "roofline",
        index: "1.3",
        title: "Roofline、算术强度与 GEMM 优化",
        minutes: 20,
        level: "高频",
        summary:
          "Roofline 把“为什么慢”变成一个可计算问题：每搬 1 字节做多少 FLOPs，决定你碰到的是带宽屋顶还是算力屋顶。大多数 LLM 推理优化，本质上是在提高有效算术强度或换一个更低的屋顶。",
        readings: [
          {
            heading: "屋脊点：计算受限与带宽受限的分界",
            body:
              "算术强度 I = FLOPs / Bytes，单位是 FLOPs/Byte。硬件屋顶由两部分组成：斜线是峰值内存带宽 × I，水平线是峰值算力。两线交点叫 ridge point：I_ridge = Peak FLOPS / Peak BW。I 小于 ridge point 时，即使算力全空也快不了；I 大于它时，多搬数据也换不来吞吐。",
            bullets: [
              "以 312 TFLOPS FP16、2 TB/s 带宽粗算，ridge point ≈ 156 FLOPs/Byte；实际 kernel 还受缓存、指令与占用率影响。",
              "以 C=A+B 为例，每个元素只做 1 FLOP，却要读 A、B 并写 C：FP32 约 1/12≈0.083 FLOP/Byte，FP16 约 1/6≈0.167 FLOP/Byte，几乎没有复用，是典型 memory-bound。",
              "GEMM 有大 tile 后可把每个读入元素复用 b×b 次，算术强度随 tile 增大而上升；上限受寄存器与 shared memory 约束。",
            ],
          },
          {
            heading: "GEMM 与算子融合如何改变屋顶",
            body:
              "朴素 GEMM 每个输出都从 global memory 读 A/B；分块后先将 A/B tile 搬到 shared memory，再在线程寄存器中形成 register tile。这样可同时提高 data reuse 与 ILP。进一步提高时可使用双缓冲让搬运与计算重叠、向量化 load/store、减少 bank conflict，最后把矩阵乘累加映射到 Tensor Core / WGMMA。",
            bullets: [
              "Fusion 的价值是减少中间结果写回 HBM，例如 LayerNorm + Residual + Activation 可少一次甚至多次张量往返。",
              "融合不是免费：更多中间状态意味着寄存器压力上升，Occupancy 下降，甚至触发 spill。",
              "性能归因先看 roofline 位置，再决定减访存、提复用还是换计算单元；不要一上来盲调 block size。",
            ],
          },
        ],
        formula: {
          label: "Roofline 两行公式",
          expression:
            "I = FLOPs / Bytes　；　I_ridge = Peak FLOPS / Peak BW",
          note:
            "若 I < I_ridge，性能上界 ≈ BW × I；若 I > I_ridge，性能上界 ≈ Peak FLOPS。",
        },
        interview: {
          question: "一个 4K×4K FP16 GEMM，为什么可能跑满算力，而 batch=1 的 7B Decode 跑不满？",
          answer:
            "GEMM 的输出元素共享输入行/列，tile 后可达到很高的算术强度，容易进入 compute-bound。Decode 每步每个权重基本只参与一次乘加：计算约 2N FLOPs，却读取 N×bytes，因此 I = 2/bytes FLOPs/Byte。FP16/BF16 的 bytes=2，I 约为 1 FLOP/Byte（若权重仅 1 字节才接近 2），远低于 GPU 的 ridge point，所以被 HBM 带宽限制。",
        },
        pitfall:
          "只报 FLOPs 总量或只报“用了 Tensor Core”。真正的判断必须同时知道读写字节数、有效峰值和 profiler 里的 memory/compute throughput。",
        takeaway:
          "Roofline 不是绘图题，而是优化决策树：先分类瓶颈，再选择复用、融合、量化、并行或换算法。",
        sourceIds: ["cuda-guide", "leetcuda", "infra-why"],
      },
      {
        id: "memory-ledger",
        index: "1.4",
        title: "训练显存四本账与显存优化",
        minutes: 24,
        level: "高频",
        summary:
          "训练显存 = 静态状态 + 激活 + 临时 buffer + 碎片。把“参数量 × 精度”当全部答案，通常在面试第一轮就会被追问穿；必须按参数、梯度、优化器状态和激活分别建账。",
        readings: [
          {
            heading: "静态状态：参数量之外的 16–20 字节",
            body:
              "以混合精度 Adam 粗估，每个参数至少涉及：FP16/BF16 参数 2B、梯度 2B、FP32 master weight 4B、一阶动量 4B、二阶动量 4B，合计约 16B/参数；不同框架实现可能再带 FP32 梯度副本、workspace 或对齐开销，工程上常按 16–20B 估。70B 参数仅静态状态就约 1.12–1.4TB，远大于 FP16 推理权重 140GB。",
            bullets: [
              "SGD without momentum 的状态轻很多，但大模型预训练主流是 Adam/AdamW，面试默认按 Adam 说明假设。",
              "LoRA/QLoRA 冻结主干，只存少量 adapter 参数与其状态；Optimizer 状态显著减少，但前向/反向的计算激活仍存在。",
              "ZeRO-1/2/3 分别切优化器状态、梯度和参数；它们减少的是不同静态账本。",
            ],
          },
          {
            heading: "激活与临时 buffer：为什么和序列长度强相关",
            body:
              "每层保存的 Q/K/V、Attention 输出、MLP 中间值、softmax 统计量与残差，大致随 B × S × H × L 增长；若实现显式保存 S×S Attention 矩阵，还会出现 B × H × S² 项。FlashAttention 避免实例化 N×N 中间矩阵，因此长序列激活显著下降。Activation checkpointing 只保留少量边界，在反向时重算段内前向，用额外计算换激活显存。",
            bullets: [
              "梯度检查点不减少权重、梯度或优化器状态，重算的是激活。",
              "张量并行会切每层激活宽度，流水线并行通常保留多个 micro-batch 的在飞激活；二者峰值模型不同。",
              "CUDA allocator 缓存、分布式通信 bucket、编译器 workspace 与碎片会让实测高于纸面值。",
            ],
          },
        ],
        formula: {
          label: "训练显存的第一版估算",
          expression:
            "M_train ≈ N × C_state + M_activation(B,S,L,H) + M_temp",
          note:
            "混合精度 Adam 的 C_state 常取 16–20B/param；先说明实现，再给数量级，不把经验常数说成绝对常数。",
        },
        table: {
          title: "不同方案的账本差异",
          headers: ["方案", "主要减少什么", "代价 / 边界"],
          rows: [
            ["Activation Checkpointing", "激活显存", "反向重算前向，步时间上升"],
            ["ZeRO-1 / 2 / 3", "优化器状态 / 梯度 / 参数", "AllGather、ReduceScatter 与实现复杂度逐级上升"],
            ["Offload", "GPU 上的状态或参数", "PCIe / NVMe 搬运，是否更快取决于重叠"],
            ["LoRA / QLoRA", "可训练参数与优化器状态", "冻结主干激活仍在，量化需评测质量"],
          ],
        },
        interview: {
          question: "7B 模型 FP16 推理约 14GB，为什么全量混合精度 Adam 训练不能只准备 28GB？",
          answer:
            "14GB 只是 2B/参数的推理权重，28GB 也只是再加上一份 FP16 梯度。Adam 还含 FP32 master weight 和两份动量，静态状态通常到 112–140GB；训练还要保存激活、通信 bucket、workspace 与碎片。因此必须叠加 ZeRO/FSDP、checkpointing、并行或 offload。",
        },
        pitfall:
          "不要把“梯度检查点”说成减少参数量，也不要把 LoRA 的优化器节省等同于训练激活完全消失。",
        takeaway:
          "面试时先给假设：精度、优化器、并行度、batch 与序列长度；再分本账估算，最后才说优化手段。",
        sourceIds: ["zero-paper", "deepspeed-docs", "fsdp-docs", "llm-notes"],
      },
      {
        id: "kv-flash-decode",
        index: "1.5",
        title: "KV Cache、FlashAttention 与 Decode 下界",
        minutes: 25,
        level: "高频",
        summary:
          "把这一章的三个公式连起来，你就能解释现代推理系统 80% 的设计：KV Cache 决定并发上限，FlashAttention 降低 Attention 的 HBM 往返，权重字节除以带宽决定单请求 Decode 的理论下界。",
        readings: [
          {
            heading: "KV Cache 是并发服务的硬预算",
            body:
              "每个 token、每层、每个 KV head 都要保存一份 K 和一份 V，所以 M_KV = 2 × B × S × L × H_kv × d_head × bytes。它与参数量无关，只由模型结构、并发 B、上下文长度 S 和精度共同决定。比如 70B、L=80、H_kv=8、d_head=128、FP16 时，每 token 的 KV 是 2×80×8×128×2 = 327,680B ≈ 320KB；32K 上下文的一份序列就要约 10GB。",
            bullets: [
              "GQA/MQA 减少 H_kv；MLA 缓存低维潜向量并在计算时投影；KV 量化和 PagedAttention 分别减少字节数与碎片。",
              "Prefix Cache 复用已计算前缀的 KV；共享前缀越长、请求越重复，收益越明显。",
              "最大并发不是“权重剩下多少显存除以平均长度”这么简单，还需给输出增长、workspace 和安全水位留余量。",
            ],
          },
          {
            heading: "FlashAttention 是 IO-Aware，不是近似算法",
            body:
              "标准 Attention 会把 S×S 分数矩阵写回 HBM，再读回做 softmax、再读写 V 的乘积。FlashAttention 把 Q/K/V 切成 tile，搬进片上 SRAM；用 online softmax 维护每行的当前最大值 m、归一化因子 l 和输出累加 O，边扫描 K/V tile 边更新最终结果。它仍计算精确 Attention，数学复杂度仍是 O(S²d)，但把 HBM 中间量从 O(S²) 降为 O(Sd)。",
            bullets: [
              "FlashAttention 的收益在长序列、小 batch 与 Attention 占比较高的模型中更明显。",
              "FA-2 继续改善 tile 工作划分、并行度、warp 分工与 non-matmul FLOPs 占比。",
              "Decode 时单个 query 对长 KV 的读取仍受 KV Cache 字节数与带宽限制；FlashAttention 不能凭空消除历史 KV 读取。",
            ],
          },
          {
            heading: "7B Decode 的理论下界怎么算",
            body:
              "每个权重在单步 Decode 中约做一次乘加，计算约 2N FLOPs，却要从 HBM 读 N × bytes，所以算术强度 I=2/bytes FLOPs/Byte：FP16/BF16（2 字节）约 1 FLOP/Byte，只有 1 字节权重时才接近 2。它远低于现代 GPU 的 ridge point，因此时间下界近似为权重字节数除以有效 HBM 带宽：7B×FP16=14GB，在 2TB/s 下约 7ms/token，即约 143 token/s 的乐观上限。",
            bullets: [
              "真实延迟还要加 KV 读取、kernel launch、通信、MoE 路由与带宽利用率损失。",
              "Batch 增大时多个请求共享权重读取，吞吐可快速增加；进入 compute-bound 后继续加 batch 的收益趋缓而 TPOT 上升。",
              "INT4 若能把权重字节降到约 3.5GB，且 kernel 原生高效消费低比特，理论 Decode 下界也会约降到四分之一。",
            ],
          },
        ],
        formula: {
          label: "两条面试必写公式",
          expression:
            "M_KV = 2 × B × S × L × H_kv × d_head × bytes　；　t_decode ≥ N × bytes / BW",
          note:
            "第一条估容量，第二条估单步速度。两条公式分别回答“能放多少并发”和“单 token 为什么难快”。",
        },
        table: {
          title: "三类技术省的其实是不同资源",
          headers: ["技术", "主要节省", "不能解决的问题"],
          rows: [
            ["GQA / MLA", "KV head 数或 KV 表示维度", "Attention 仍要访问所有历史位置"],
            ["FlashAttention", "Attention 中间矩阵的 HBM IO", "权重读取和 Decode 历史 KV 读取"],
            ["权重量化", "权重显存与 Decode 读取字节", "激活离群值、量化误差与 kernel 支持"],
          ],
        },
        interview: {
          question: "有 80GB 卡、7B FP16 权重 14GB，序列平均 4K，能否直接算出能放多少并发？",
          answer:
            "只能先做上界估算：可用显存≈总显存−权重−workspace−安全水位；每条序列 KV=2×S×L×H_kv×d_head×bytes。实际还要考虑最大输入/输出长度、PagedAttention 最后一块碎片、Prefix 命中、预分配策略与调度水位。面试中把假设列出来，比硬报一个并发数更重要。",
        },
        pitfall:
          "不要把 Decode 的时间按 FP16 峰值算力相除；也不要说 FlashAttention 把复杂度降到 O(N) 或“近似注意力”。",
        takeaway:
          "能写 KV 公式、能从算术强度推出 Decode 下界、能说明 FlashAttention 减少的是 HBM IO，第一周的地基就真正立住了。",
        sourceIds: ["paged-attention", "flashattention", "flashattention-2", "vllm-docs"],
      },
      {
        id: "attention-family",
        index: "1.6",
        title: "MHA、MQA、GQA 与 MLA：KV 预算的结构解法",
        minutes: 24,
        level: "高频",
        summary:
          "Attention 变体解决的核心矛盾不是“Attention 公式难”，而是 KV Cache 随上下文与并发线性增长。MQA/GQA 从 head 数做共享，MLA 则把 KV 压到低维潜空间，再在计算时恢复。",
        readings: [
          {
            heading: "从 MHA 到 GQA：共享 K/V head",
            body:
              "标准 MHA 中每个 Query head 都有独立 K/V head，表达最灵活，但每 token 每层的 KV 元素数为 2 × H_q × d_head。MQA 让所有 Query head 共享 1 组 K/V，把 KV Cache 降到约 1/H_q，但可能损失容量与训练稳定性；GQA 折中为 G 组 KV head，使每个 K/V head 被 H_q/G 个 Query head 复用。组数 G 可以直接从模型 config 的 num_kv_heads 读取。",
            bullets: [
              "GQA 的权重 K/V 投影输出维变成 G×d_head，输出投影仍需映射回 H_q×d_head。",
              "KV Cache 与 Decode 读取字节随 G/H_q 缩小，权重总量只小幅下降，因此主要收益出现在推理服务端。",
              "TP 切分 GQA 时要检查 G 能否被 TP 整除；若不能，KV head 需要复制或使用混合切分策略。",
            ],
          },
          {
            heading: "MLA：缓存潜向量而不是完整 K/V",
            body:
              "Multi-head Latent Attention 先把隐藏状态投影到低维潜向量 c_t，并只把 c_t 存入 KV Cache；计算时再把 c_t 上投影成各 head 的 K/V。为兼容 RoPE，模型额外保留一小段携带位置信息的解耦 key 维度，不参与低秩压缩。这样可在维持多头表达能力的同时，把每 token KV 字节压得远小于 MHA。",
            bullets: [
              "MLA 的收益来自低秩压缩与解耦 RoPE，不是简单“删掉一部分 head”。",
              "推理时每个 token 的 cache 是潜向量加 RoPE key；实现与普通分页 KV tensor 的形状不同。",
              "权重上多了下投影/上投影矩阵，算力与带宽取舍需一起看；高 batch 时未必仍优于 GQA。",
            ],
          },
        ],
        formula: {
          label: "每个 token 每层的 KV 元素数",
          expression:
            "MHA: 2×H_q×d　GQA: 2×H_kv×d　MLA: d_c + d_rope",
          note:
            "上面是单层元素数，再乘层数、序列长度、batch 与 bytes 才是总 KV Cache。",
        },
        table: {
          title: "Attention KV 方案对比",
          headers: ["方案", "K/V head 组织", "主要代价 / 收益"],
          rows: [
            ["MHA", "每个 Query head 独立 K/V", "表达自由，KV Cache 最大"],
            ["MQA", "所有 Query 共享 1 组 K/V", "KV 最小，容量损失通常最明显"],
            ["GQA", "Query 按组共享 G 组 K/V", "质量与 KV 成本的常用折中"],
            ["MLA", "缓存低维潜向量 + decoupled RoPE", "KV 很省；投影结构与 kernel 更复杂"],
          ],
        },
        interview: {
          question: "GQA 把 KV head 从 32 降到 8，KV Cache 是降到 1/4 还是 1/8？参数量也降到 1/4 吗？",
          answer:
            "相对同 d_head 的 MHA，KV Cache 约降到 8/32=1/4，不是 1/8。参数量只减少 K/V 输入/输出投影中与 head 数成比例的部分，Q 投影、输出投影和 MLP 不变，所以总参数量不会按 1/4 下降。",
        },
        pitfall:
          "不要把 GQA 的 num_kv_heads 当成 num_attention_heads，也不要把 MLA 说成“不存 KV”。",
        takeaway:
          "看到 KV 预算先问：每 token 每层存多少元素？再用 H_kv 或潜维度解释它为什么小。",
        sourceIds: ["llm-notes", "megatron-paper", "deepseek-v3", "vllm-docs"],
      },
      {
        id: "position-encoding",
        index: "1.7",
        title: "RoPE、ALiBi 与长上下文外推",
        minutes: 22,
        level: "核心",
        summary:
          "Transformer 本身对 token 顺序不敏感，位置编码负责把“谁在前、谁在后”注入 Q/K 或 Attention logits。RoPE 是当前主流 LLM 的默认选择，长上下文则是在频率、缩放、训练长度与 KV 预算之间做外推。",
        readings: [
          {
            heading: "RoPE：把相对位置变成旋转",
            body:
              "RoPE 把 Q/K 的每对维度看成二维向量，按位置 m 乘一个角度随频率变化的旋转矩阵。因为旋转矩阵满足内积只依赖相对位置 m−n，Attention score 自然感知相对距离。它通常作用在 Q/K 的特定维度上，不改变 Attention 以外的形状，也不为每个位置学习一张固定表。",
            bullets: [
              "高频维度对近距离敏感，低频维度负责更长距离；base/frequency 决定可表达的位置范围。",
              "RoPE 存在 Q/K cache 中；若采用 MLA，还要单独保留一小段带 RoPE 的解耦 key。",
              "训练长度之外直接外推常出现注意力熵与分数尺度异常，需要位置插值、NTK/YaRN 等缩放或继续训练。",
            ],
          },
          {
            heading: "ALiBi 与长上下文训练",
            body:
              "ALiBi 不旋转 Q/K，而是在 Attention logits 上加一个与 head 相关的线性距离惩罚，使远距离位置更受抑制，天然偏向局部但仍保留长距离路径。现代 LLM 更常用 RoPE + 长度扩展，因为它在预训练吞吐与硬件 kernel 上更成熟；真正上线长上下文时，必须同时验证位置外推、KV 显存、Prefill 算力和检索质量。",
            bullets: [
              "“支持 128K context”不等于“128K 全位置都同样有效”；要看长文检索、复制、代码和位置鲁棒性。",
              "KV Cache 随 S 线性增长，Prefill Attention 随 S²d 增长；长上下文成本既有容量项也有计算项。",
              "RoPE 缩放会影响已有 checkpoint 的有效长度，升级 tokenizer/位置策略要版本化并做回归。",
            ],
          },
        ],
        formula: {
          label: "RoPE 的相对位置性质",
          expression:
            "⟨R(m)q, R(n)k⟩ = ⟨q, R(n−m)k⟩",
          note:
            "位置 m、n 只通过差值进入内积，因此 Attention score 感知相对距离；具体频率由每对维度的 θ_i 决定。",
        },
        interview: {
          question: "把模型上下文窗口从 8K 扩到 128K，为什么不能只把 max_position 改大？",
          answer:
            "位置编码在训练分布外需要外推，Attention 分布与 RoPE 频率可能变得不稳定；同时长文训练样本、位置鲁棒性和任务评测都需要适配。推理侧 KV Cache、Prefill FLOPs、调度公平性与显存水位也会随长度显著变化，必须一起验证。",
        },
        pitfall:
          "不要把上下文长度只当作一个配置参数；它是模型训练分布、位置编码、KV 管理、算力与评测共同决定的系统能力。",
        takeaway:
          "RoPE 回答相对位置如何进入 QK 内积；长上下文回答位置外推、训练长度与推理成本如何一起闭环。",
        sourceIds: ["llm-notes", "infra-why", "aiinfraguide"],
      },
      {
        id: "cuda-kernel-optimization",
        index: "1.8",
        title: "CUDA 算子优化：Reduce、GEMM、融合与 Profiling",
        minutes: 27,
        level: "高频",
        summary:
          "面试中的 CUDA 不会停在 `__global__` 语法，而是沿着“正确性 → 合并访存 → 复用 → 并行与占用率 → Profiler 证据”追问你如何把一个 kernel 做快。",
        readings: [
          {
            heading: "Reduce 与 GEMM 的优化路线",
            body:
              "Reduce 从每线程串行累加开始，关键是每轮让半数活跃线程归约、避免 Warp 空洞；把跨步访问改连续加载、提升每线程 ILP、用 shared memory 做块内树形归约，最后 32 个元素用 Warp shuffle 收尾，再做跨 Block 二阶段归约。GEMM 则从 naive 每线程一个输出出发，依次做 shared memory tile、register tile、双缓冲、向量化、Warp 分工、消除 bank conflict，最后映射到 Tensor Core / CUTLASS 风格 MMA。",
            bullets: [
              "Fusion 减少中间张量写回 HBM，但会增加寄存器压力与实现复杂度，收益边界要用 Roofline 与 Nsight 判断。",
              "CUDA Graph 把多次 launch 捕获成一次重放，降低小 kernel、动态控制流稳定场景的 CPU 启动开销。",
              "动态 shape 会让 kernel 编译/选择、padding、occupancy 与通信形状都变化；推理引擎常按 bucket 或 cache key 复用编译结果。",
            ],
          },
          {
            heading: "怎么用 Nsight 给出证据",
            body:
              "先用 Nsight Systems / PyTorch Profiler 看时间线和 CPU-GPU gap，找到最值得优化的 kernel；再用 Nsight Compute 看 memory throughput、compute throughput、achieved occupancy、warp stall、register spills、sector 数和 bank conflict。每次只改一个假设，并同时保留正确性测试与不同 shape 的基准，防止只对某个 M 维过拟合。",
            bullets: [
              "Long scoreboard stall 常指等待 global memory；barrier stall 可能是同步或负载不均；MIO throttle 可能是 shared memory/特殊指令压力。",
              "用算术强度与屋顶判断 kernel 应该先减访存还是提计算效率，不要盲调 block size。",
              "性能表格必须有 GPU 型号、精度、shape、warmup、重复次数、分位数与 baseline。",
            ],
          },
        ],
        table: {
          title: "CUDA 优化问题的回答顺序",
          headers: ["阶段", "要做什么", "证据"],
          rows: [
            ["正确性", "边界、mask、dtype、跨 Block 二阶段", "单元测试与小 shape 对照"],
            ["访存", "合并、连续加载、shared tile、swizzle", "sector 数、bank conflict、有效带宽"],
            ["并行", "warps、ILP、occupancy、寄存器/共享内存", "Nsight achieved occupancy / stalls"],
            ["专用硬件", "Tensor Core、向量化、异步拷贝、CUDA Graph", "FLOPs 利用率、launch gap、端到端收益"],
          ],
        },
        interview: {
          question: "你写完一个 vector add 和一个 GEMM，都说“带宽利用率 80%”，为什么优化重点完全不同？",
          answer:
            "FP32 vector add 每元素 1 FLOP、读 A/B 并写 C 共 12 字节，I≈0.083 FLOP/Byte（FP16 约 0.167），80% 有效带宽通常已经接近它的屋顶，优化空间主要是减少事务、向量化和 launch 开销。GEMM 有 tile 复用，同样 80% 带宽可能意味着计算/搬运比例还未调好，应该继续增大 tile、提升 Tensor Core 利用率或减少冗余访存，而不是把 DRAM 带宽当最终目标。",
        },
        pitfall:
          "不要用“block 调到 256、shared memory 开到 48KB”当优化结论；必须有瓶颈分类和 profiler 指标。",
        takeaway:
          "算子题讲三层：算法如何减少工作、映射如何提高复用、Profiler 如何证明瓶颈真的移动。",
        sourceIds: ["leetcuda", "cuda-guide", "infra-305", "career-roadmap"],
      },
      {
        id: "mixed-precision",
        index: "1.9",
        title: "FP16、BF16、TF32 与 FP8：混合精度数值账本",
        minutes: 23,
        level: "高频",
        summary:
          "混合精度不是“把 dtype 全改成 half”。真正的做法是让矩阵乘尽量用低精度 Tensor Core，让参数更新与关键数值路径保留足够精度，并用 grad scaling、loss scaling 与缩放策略控制溢出。",
        readings: [
          {
            heading: "格式选择：范围与尾数的权衡",
            body:
              "FP16 有 10 位尾数、5 位指数（最大约 65504），精度较高但动态范围小；BF16 有 7 位尾数、8 位指数，范围接近 FP32，训练更不容易溢出但每步精度略粗。TF32 是 NVIDIA Ampere 起用于矩阵乘的内部格式，保留 FP32 指数与较少尾数，兼顾范围和 Tensor Core 吞吐；FP8 的 E4M3/E5M2 则把动态范围与尾数进一步压缩，需要分块 scaling。",
            bullets: [
              "FP16/BF16 GEMM 的乘加通常做 FP32 累加，再写回低精度；累加器精度决定长 K 维是否稳定。",
              "FP16 训练常需 GradScaler/loss scaling，把梯度放大到可表示范围后再反缩放；BF16 通常不需要，但并非“永不溢出”。",
              "LayerNorm/RMSNorm、softmax、残差、主权重、优化器状态常保留 FP32/BF16 高精度，不能整网一刀切。",
            ],
          },
          {
            heading: "FP8 训练与量化部署",
            body:
              "FP8 训练的成功依赖三件事：硬件 Tensor Core 原生支持、细粒度 scaling（per-tensor/per-block/tile）、延迟 scaling 与 amax 历史。前向权重/激活常用 E4M3，反向对动态范围敏感的梯度可用 E5M2；关键路径与累加保持高精度。推理 FP8 还会使用权重 scale 与激活 scale，kernel 必须原生消费这些 scale，否则可能只是显存变小。",
            bullets: [
              "监控 loss spike、grad norm、overflow/underflow 与 scale 最大值，不能只看无 NaN。",
              "FP8 checkpoint 与 BF16 master 之间要有转换策略，推理部署要固定 scale 或在线统计策略。",
              "混合精度会影响数值稳定性、通信量与显存；在 ZeRO 通信中 fp16/bf16 梯度可节省带宽，但归约精度要评估。",
            ],
          },
        ],
        table: {
          title: "常见训练/推理精度格式",
          headers: ["格式", "特点", "典型用途 / 风险"],
          rows: [
            ["FP32", "范围与精度都高，算力/带宽成本最大", "优化器状态、归一化、累加"],
            ["TF32", "FP32 指数 + 较少尾数，NVIDIA Tensor Core", "矩阵乘内部计算，精度低于 FP32"],
            ["BF16", "范围大、尾数少", "LLM 训练主力；仍需关注数值噪声"],
            ["FP16", "尾数多、范围小", "训练需 loss scaling；易上溢/下溢"],
            ["FP8", "极低比特，依赖 scaling", "新硬件训练/推理；校准与稳定性复杂"],
          ],
        },
        formula: {
          label: "混合精度静态显存",
          expression:
            "约 2B 权重 + 2B 梯度 + 4B 主权重 + 8B Adam 动量 = 16B/参数",
          note:
            "若只做低精度推理，通常只需权重 2B/参数；训练状态与激活另算。",
        },
        interview: {
          question: "为什么 BF16 比 FP16 更适合大模型训练，却不一定在推理延迟上更快？",
          answer:
            "BF16 指数位更多、动态范围接近 FP32，减少 loss spike 与 overflow，训练更稳。两者在支持的 GPU 上 Tensor Core 吞吐和 2 字节存储通常相同，所以推理延迟差别主要来自 kernel、带宽与模型质量，而不是 BF16 天生更快；在一些老硬件或 kernel 上 FP16 可能更成熟。",
        },
        pitfall:
          "不要把 TF32、FP16、BF16、FP8 混成一个“半精度”；也不要认为低精度矩阵乘意味着所有中间状态都低精度。",
        takeaway:
          "混合精度题要讲清楚：哪些张量用什么 dtype、累加在哪里、缩放怎么做、溢出怎么监控、收益落在算力还是带宽。",
        sourceIds: ["deepspeed-docs", "zero-paper", "llm-notes", "deepseek-v3"],
      },
      {
        id: "model-components",
        index: "1.10",
        title: "Transformer 组件、参数量与 FLOPs 估算",
        minutes: 22,
        level: "核心",
        summary:
          "把 RMSNorm、SwiGLU、残差与 MoE 放回参数量和计算量公式，能让你在面试里快速判断 7B/70B 模型的权重、KV、Prefill FLOPs 与 Decode FLOPs 是否合理。",
        readings: [
          {
            heading: "组件为什么这样设计",
            body:
              "Pre-Norm 把归一化放在子层输入侧，让残差主路梯度更稳定，深层 Transformer 更容易训练；RMSNorm 去掉均值中心化，只按均方根缩放，计算更轻。SwiGLU MLP 把传统两层 FFN 变成门控路径：W_gate 与 W_up 两条投影逐元素乘后再经 W_down，用更少的激活参数获得更强表达能力。 residuals 负责传递梯度与恒等信息，Dropout 在预训练中提供正则。",
            bullets: [
              "Llama 风格 block：RMSNorm → Attention → 残差 → RMSNorm → SwiGLU MLP → 残差。",
              "传统 FFN 隐藏维常约为 4H；标准 SwiGLU 使用 W_gate/W_up/W_down 三块矩阵，为控制参数量通常把中间维取约 8/3H（按硬件对齐，例如 11008≈2.69×4096）。",
              "MoE 把单个 FFN 换成多个专家与 Router，每 token 只激活 top-k 专家；总参数按专家总数增长，激活参数按 top-k 增长。",
            ],
          },
          {
            heading: "参数量与 FLOPs 的快速估算",
            body:
              "以标准 Dense Transformer 为例，每层 Attention 的 Q/K/V/O 四个 H×H 矩阵约 4H² 参数；若 K/V 用 GQA，则投影维度更小。MLP 若三个矩阵为 H×I，参数约 3HI。Embedding 与 LM head 约 V×H（是否共享权重看实现），总参数约 L×(4H²+3HI) + embedding。一次前向的矩阵乘 FLOPs 粗估约 2×参数量×token 数；Attention score 还要额外近似 4×L×B×S²×H 的项。",
            bullets: [
              "7B 模型 FP16 权重约 14GB，是“2 字节 × 70 亿”数量级，不是精确由隐藏维推出。",
              "Prefill 处理 S 个 token 的计算量随 token 数线性在前馈乘上增长，Attention 项随 S² 增长。",
              "Decode 每 token 前馈乘约 2N FLOPs，但权重读取 N×bytes 是主要瓶颈；MoE 激活 FLOPs 要按激活专家数算。",
            ],
          },
        ],
        formula: {
          label: "Dense Transformer 参数量粗估",
          expression:
            "N ≈ L × (4H² + 3HI) + V × H　（GQA / MLA / bias 会改变系数）",
          note:
            "用于数量级检查和面试反推；真实参数量应读取模型 config 或 safetensors 索引。",
        },
        table: {
          title: "组件对训练/推理的影响",
          headers: ["组件", "主要作用", "系统影响"],
          rows: [
            ["RMSNorm", "稳定深层训练、计算轻", "通常保留 FP32/BF16，融合进相邻 kernel"],
            ["SwiGLU", "门控 FFN 提升表达", "MLP 参数/计算占比高，影响 TP 切分"],
            ["RoPE", "相对位置", "作用在 Q/K，长文外推需策略"],
            ["MoE Router", "稀疏激活专家", "总参数、All-to-All、负载均衡与容量因子"],
          ],
        },
        interview: {
          question: "已知 7B、L=32、H=4096，如何快速验证参数量大致合理？",
          answer:
            "忽略 GQA、bias 与 embedding，单层约 4H²（Attention）+ 3×4096×约 11008（MLP）≈ 200M 量级，32 层约 6.4B，再加 embedding/LM head 与细节约 7B，数量级吻合。关键不是背精确系数，而是能解释 H²、HI、V×H 分别来自哪里。",
        },
        pitfall:
          "不要只背“7B 有 70 亿参数”；要能说出参数来自 Attention、MLP、Embedding 哪里，以及 GQA/SwiGLU 会改变哪一部分。",
        takeaway:
          "模型组件与系统账本要双向连接：结构变化会改变参数量、KV、激活、计算图与并行切分。",
        sourceIds: ["megatron-paper", "llm-notes", "aiinfraguide"],
      },
    ],
  },
  {
    id: "week-2",
    week: "W02",
    title: "训练：把模型切开",
    subtitle: "DDP → ZeRO / FSDP → TP / PP / EP → 长上下文 → RLHF → Checkpoint",
    theme: "分布式训练",
    outcome:
      "能为 70B 级模型说明每种并行的切分对象、显存收益与通信位置，并沿着 rank、collective、GPU、网络、慢节点的顺序排查训练故障。",
    chapters: [
      {
        id: "ddp-collectives",
        index: "2.1",
        title: "DDP、梯度桶与集合通信",
        minutes: 20,
        level: "基础",
        summary:
          "DDP 是最容易理解的数据并行：每张卡拥有完整模型与完整状态，只负责不同数据分片；反向传播时把各卡梯度求平均。真正需要讲清楚的是通信何时发生、通信量多大，以及怎样与计算重叠。",
        readings: [
          {
            heading: "从局部梯度到全局更新",
            body:
              "设数据并行度为 D，effective batch ≈ 每卡 local batch × D × gradient accumulation steps。每张卡独立完成前向和反向，得到局部梯度；DDP 的反向 hook 在梯度就绪后按 bucket 做 AllReduce（通常是求和后除以 D），保证各卡更新前看到同一全局梯度。Bucket 按逆序参数顺序聚合，越早完成反传的层越早启动通信。",
            bullets: [
              "Gradient accumulation 用多次前向/反向累积梯度，只做一次参数更新；它扩 batch 但不减少每步激活峰值。",
              "find_unused_parameters 会改变图遍历与 bucket 就绪判断，带来开销，只在确实存在未参与 loss 的参数时开启。",
              "大 batch 常配合 linear/sqrt scaling 与 warmup，但稳定性还依赖优化器和数据；不存在对所有模型通用的学习率公式。",
            ],
          },
          {
            heading: "Ring AllReduce 的通信量",
            body:
              "N 个 rank 组成环，算法拆成 ReduceScatter 与 AllGather 两个阶段。每个阶段各 rank 收发约 (N−1)/N × S 字节，因此整个 AllReduce 每 rank 约 2(N−1)/N × S。数据越大越接近 2S，小消息则更容易受 α×步数与启动延迟支配。",
            bullets: [
              "通信时间粗模 T ≈ α × steps + β × bytes；α 是延迟项，β 是单字节传输时间。",
              "NVLink、PCIe、InfiniBand 的带宽和跨机跳数差一个数量级，所以“有多少卡”不够，必须知道拓扑。",
              "通信与计算能否重叠取决于 bucket 大小、反向顺序、流优先级和后端调度。",
            ],
          },
        ],
        formula: {
          label: "单卡 AllReduce 收发量",
          expression:
            "V_rank(AllReduce) ≈ 2 × (N − 1) / N × S",
          note:
            "S 是待归约张量字节数；N 越大越接近每卡 2S，但总通信随参与 rank 数增加。",
        },
        interview: {
          question: "为什么 DDP 的通信通常能和反向传播重叠，但同步点仍然会拖慢训练？",
          answer:
            "反向传播按层产生梯度，DDP 把参数分桶，bucket 一就绪就启动 AllReduce，因此大量通信可以与其他层的反传重叠。但最后一个 bucket 必须完成归约，优化器才能更新；慢网卡、straggler 或大 bucket 会把尾部通信暴露在关键路径上。",
        },
        pitfall:
          "不要把 gradient accumulation 当作显存优化；它不减少单次 micro-batch 的激活显存，只是减少优化器更新频率。",
        takeaway:
          "DDP 的三件事：每卡全量状态、数据切分、梯度 AllReduce；通信量用 Ring 公式，性能看 bucket 与拓扑。",
        sourceIds: ["nccl-docs", "fsdp-docs", "infra-305"],
      },
      {
        id: "zero-fsdp",
        index: "2.2",
        title: "ZeRO-1/2/3 与 FSDP 的状态切分",
        minutes: 22,
        level: "高频",
        summary:
          "ZeRO/FSDP 没有改变数据并行的数学结果，它们只是把原本每卡重复保存的训练状态切开。每升级一个阶段，就多切一份状态，也多引入一种动态收集通信。",
        readings: [
          {
            heading: "三个 ZeRO 阶段到底切什么",
            body:
              "ZeRO-1 把优化器状态切成 D 份，每卡只更新自己负责的那一份，因此静态显存首先大幅下降；ZeRO-2 再把梯度切成 D 份；ZeRO-3 连参数也切，只在前向/反向需要某一层时 AllGather 出完整参数，用完立即释放。ZeRO-3 把单参数静态显存近似从 16B 降到 16B/D（不计通信 bucket 与临时参数），但通信最频繁。",
            bullets: [
              "ZeRO-1 需要对更新后的参数做 AllGather；ZeRO-2 在前向仍需完整参数，但梯度用 ReduceScatter。",
              "ZeRO-3 每层动态 AllGather 参数，反向按需再收集，梯度通过 ReduceScatter 分片保存。",
              "FSDP 是 PyTorch 原生实现，FULL_SHARD 对应全切参数思路，SHARD_GRAD_OP 相当于切梯度/优化器但前向保留完整参数，近似 ZeRO-2 取舍。",
            ],
          },
          {
            heading: "显存、通信与实现的三角取舍",
            body:
              "切得越彻底，单卡显存越低，但 AllGather/ReduceScatter 越频繁，对网络和 overlap 越敏感。FSDP 用 wrap policy 把模型按 Transformer block 等单元包装，并通过预取下一层参数、限制并发 all-gather 把通信与计算重叠。Offload 可把优化器状态或参数放到 CPU/NVMe，但 PCIe/NVMe 搬运率不足时，节省显存会以吞吐下降为代价。",
            bullets: [
              "模型刚好能在单卡完整训练时，DDP 的通信最少、实现最简单。",
              "单卡装不下静态状态时，先 ZeRO-1/2；参数本身也放不下再 ZeRO-3/FSDP。",
              "切分后每卡只拥有自己的 optimizer shard，保存 checkpoint 也必须是 sharded 格式或合并/重分片。",
            ],
          },
        ],
        table: {
          title: "ZeRO / FSDP 对照",
          headers: ["阶段", "每卡不重复保存", "核心通信 / 典型取舍"],
          rows: [
            ["DDP", "不切任何训练状态", "梯度 AllReduce；最简单、显存最高"],
            ["ZeRO-1", "优化器状态", "参数 AllGather；显存收益大、通信较温和"],
            ["ZeRO-2 / SHARD_GRAD_OP", "优化器状态 + 梯度", "ReduceScatter + AllGather；适合参数可放下"],
            ["ZeRO-3 / FSDP FULL_SHARD", "优化器状态 + 梯度 + 参数", "逐层 AllGather / ReduceScatter；最省显存、最依赖 overlap"],
          ],
        },
        interview: {
          question: "ZeRO-3 和 Tensor Parallel 都把参数切开，为什么不能互相替代？",
          answer:
            "ZeRO-3 切的是数据并行副本中的参数，每个 rank 仍会在计算某层时临时拿到完整权重，通信以按层 AllGather / ReduceScatter 为主，模型计算逻辑基本不变。TP 是把单层矩阵按列/行或 attention head 永久切到多卡，各卡协同计算同一层的不同分片，通信发生在层内且极频繁，更依赖 NVLink。",
        },
        pitfall:
          "不要把“切了参数”理解为每卡完全不传参数；ZeRO-3/FSDP 的核心正是按层动态收集与释放。",
        takeaway:
          "回答顺序是“切哪份状态 → 省多少 → 引入什么通信 → 何时比 TP 更合适”，而不是只背三个阶段名字。",
        sourceIds: ["zero-paper", "deepspeed-docs", "fsdp-docs"],
      },
      {
        id: "tensor-parallel",
        index: "2.3",
        title: "Tensor Parallel：把一层矩阵拆到多卡",
        minutes: 24,
        level: "高频",
        summary:
          "TP 把同一层内部的矩阵乘法拆开，让多卡共同完成一次前向。它的通信频繁但每次通信量大，因此最常部署在 NVLink 域内，并与 PP、DP 组成 3D 并行。",
        readings: [
          {
            heading: "Column Parallel + Row Parallel",
            body:
              "以 MLP 的 Y = XW₁ 再经过激活后乘 W₂ 为例：先把 W₁ 按输出维切列，每卡只计算一部分隐藏维，因此激活前的第一层不需要通信；随后把 W₂ 按输入维切行，每卡得到输出的一部分和，最后用 AllReduce 求和得到完整 Y。Attention 类似地按 head 维切 Q/K/V 和输出投影，每卡负责若干完整 head，避免在 QKᵀ 中间通信。",
            bullets: [
              "TP 的切分自由度受 hidden size、head 数、KV head 数和 MLP 中间维度整除关系约束。",
              "GQA 的 KV head 少，大 TP 时若按 KV head 切很快到达上限，可能需要复制 KV 或采用组合切分。",
              "Sequence Parallel 可在 LayerNorm/dropout 等非矩阵乘区按序列维切，减少这些区域的激活重复。",
            ],
          },
          {
            heading: "为什么 TP 优先留在机内",
            body:
              "每层至少有两次 AllReduce 或等价通信，频率远高于 PP。若把 TP 跨机，NCCL 集合通信会被 IB 延迟、跨交换机跳数与拥塞左右，扩展效率很快下降。因此常见拓扑是：TP 放在单机 8 卡的 NVLink 域内，DP 跨机扩副本，PP 按层切模型并跨机传激活，EP 视 MoE 规模跨节点 All-to-All。",
            bullets: [
              "TP 减少单层参数与计算延迟，适合“模型一层都放不下”或需要把单请求延迟压低。",
              "TP 不减少总计算 FLOPs；切分只改变每卡计算，通信与同步会带来额外开销。",
              "推理中 TP 还影响 KV heads 的分布，需同时检查权重显存、KV 容量和输出通信。",
            ],
          },
        ],
        formula: {
          label: "3D 并行的典型记号",
          expression:
            "World Size = D_data × T_tensor × P_pipeline　（+ E_expert）",
          note:
            "实际还会叠加 sequence/context parallel 与不同复制组；关键是说明每维切什么、通信落在哪条网络。",
        },
        table: {
          title: "DP / TP / PP / EP 切分对象对比",
          headers: ["并行方式", "切分对象", "主要通信 / 放置"],
          rows: [
            ["DP / ZeRO", "数据与训练状态副本", "AllReduce / AllGather / ReduceScatter，可跨机"],
            ["Tensor Parallel", "单层权重矩阵或 head", "层内 AllReduce / AllGather，优先 NVLink"],
            ["Pipeline Parallel", "连续层段 stage", "stage 边界点对点激活，可跨机"],
            ["Expert Parallel", "不同 MoE experts", "token All-to-All，跨机需看横向网络"],
          ],
        },
        interview: {
          question: "MLP 中 Column Parallel 后接 Row Parallel，为什么只需要最后做一次 AllReduce？",
          answer:
            "第一层按输出列切，每卡独立产出自己那段中间激活；逐元素激活函数可在各分片上直接计算。第二层按输入行切，每卡乘到自己对应的权重分片，得到的是完整输出的一部分和。因为线性变换对加法可分配，把所有分片的部分和 AllReduce 相加就得到最终输出。",
        },
        pitfall:
          "不要画成“每卡一部分层”；那是 PP。TP 是每卡都参与每一层的一部分张量计算。",
        takeaway:
          "TP 的关键词是层内切分、频繁大消息通信、NVLink 优先；回答时把切法、输出形状与通信点画出来。",
        sourceIds: ["megatron-paper", "llm-notes", "aiinfraguide"],
      },
      {
        id: "pipeline-parallel",
        index: "2.4",
        title: "Pipeline Parallel 与气泡计算",
        minutes: 21,
        level: "进阶",
        summary:
          "PP 按层把模型切成 stage，让不同 stage 处理同一批数据的不同 micro-batch。它把跨层容量压力分散到多卡，但流水线填充与排空阶段会出现 GPU 空闲，这就是 bubble。",
        readings: [
          {
            heading: "气泡从哪里来",
            body:
              "设 stage 数为 p、micro-batch 数为 m。GPipe 先连续做所有 micro-batch 的前向，等整条流水线填满后统一下发反向。理想化情况下，流水线稳定阶段有 p 个在飞 micro-batch，总步数近似 m+p−1，空闲步近似 p−1，因此 bubble ratio ≈ (p−1)/(m+p−1)。m 越大，气泡比例越小，但每个 micro-batch 的工作量变小，单卡计算效率可能下降。",
            bullets: [
              "例如 p=8、m=16 时，理想 bubble ≈ 7/23 ≈ 30.4%；这说明只加 PP 会有显著吞吐损耗。",
              "Stage 计算量不均衡会让更严重的气泡集中在最慢 stage；embedding、loss、MoE 层尤其容易失衡。",
              "每张卡在飞激活数随 micro-batch 增加，PP 省参数显存但可能增加激活显存。",
            ],
          },
          {
            heading: "1F1B 与 interleaved PP",
            body:
              "GPipe 的同步策略简单但峰值激活高。1F1B 在热身阶段后，每完成一次前向就尽快安排一个反向，使同时在飞的 micro-batch 数受控，降低激活峰值；它主要改善显存与调度，并不会凭空消除理想的 p−1 空闲步。Interleaved pipeline 给每张卡分配多个不连续 stage，每个 stage 片段更短，虚拟流水线填充/排空成本下降，气泡更小，但点对点通信次数增加。",
            bullets: [
              "1F1B 的关键约束是 warmup micro-batch 数；稳定态保持前后向交错。",
              "Interleaved PP 常用虚拟 stage 数 v 描述，气泡上界会随 v 改善，但通信与调度更复杂。",
              "工程上要同时看 stage 内存、计算均衡、P2P overlap 与在飞激活预算。",
            ],
          },
        ],
        formula: {
          label: "理想气泡比例",
          expression: "bubble_ratio ≈ (p − 1) / (m + p − 1)",
          note:
            "p 为流水线 stage 数，m 为 micro-batch 数；仅用于建立数量级，真实值受 stage 均衡与调度影响。",
        },
        interview: {
          question: "PP 的 micro-batch 越多气泡越小，为什么工程上不把 m 开到非常大？",
          answer:
            "每个 micro-batch 的矩阵行数变小，会降低 GEMM 与 GPU 利用率；更多 micro-batch 还增加调度、P2P 消息和在飞激活管理的复杂度。若显存允许，需要找“气泡下降”和“单 micro-batch 计算效率下降”的平衡点。",
        },
        pitfall:
          "不要把 1F1B 说成“完全消除气泡”，它首先解决 GPipe 同时在飞激活过多的问题；气泡仍受 p 与 m 影响。",
        takeaway:
          "PP 的回答要有三层：按什么切、气泡公式怎么来、GPipe / 1F1B / interleaved 各自改了什么。",
        sourceIds: ["gpipe-paper", "infra-305", "llm-notes"],
      },
      {
        id: "moe-nccl",
        index: "2.5",
        title: "MoE Expert Parallel、All-to-All 与 NCCL 排障",
        minutes: 25,
        level: "高频",
        summary:
          "MoE 用稀疏激活换取更大模型容量，但把计算问题变成了路由与通信问题：token 被送往不同专家，结果再汇总回来；而所有分布式并行最终都要面对同一件事，训练卡住时如何逐层定位。",
        readings: [
          {
            heading: "Expert Parallel 的数据流",
            body:
              "Router 对每个 token 计算各专家分数，选 top-k 专家并加权。EP 把不同专家放在不同卡：dispatch 阶段把 token 按目标专家发到对应 rank，专家完成 FFN 后，combine 阶段把结果送回原 token 所在 rank。两次 token 重排本质上是 All-to-All，通信量取决于 token 数、hidden size、top-k、精度、容量因子与负载是否均衡。",
            bullets: [
              "热门专家会造成长尾与显存热点；训练常用 auxiliary load-balancing loss、router z-loss 或 DeepSeek-V3 式动态偏置。",
              "容量因子决定每专家最多接多少 token；太低会 drop token 影响质量，太高会浪费计算与显存。",
              "总参数很大但每 token 激活参数少，不代表显存省：所有专家权重仍需被集群装下。",
            ],
          },
          {
            heading: "NCCL Hang 的排障顺序",
            body:
              "先确认故障范围：全部 rank、单节点还是少数 rank。然后收集各 rank 最后进入/完成的 collective、Python/C++ 堆栈、NCCL_DEBUG=INFO、GPU Xid、dmesg、IB/RoCE 与网卡状态。优先排查“某个 rank 提前抛异常或退出，导致其他 rank 永久等待”，再查 collective 顺序、shape、dtype 是否一致，随后查节点掉线、网卡选择和慢节点。",
            bullets: [
              "任何 rank 的本地错误都可能表现为其他 rank 的 NCCL timeout；必须看全量 rank 日志。",
              "用最小复现和单机/多机分段排除拓扑问题，不要只不断调大 timeout。",
              "慢节点（straggler）会让所有 rank 等它，结合 step time、通信耗时与 GPU 时钟、温度、功耗定位。",
            ],
          },
        ],
        table: {
          title: "NCCL Hang 从近到远的检查清单",
          headers: ["层级", "检查什么", "典型证据"],
          rows: [
            ["业务与 collective", "所有 rank 是否走同一调用顺序 / shape", "某个 rank 提前退出、分支条件不一致"],
            ["进程与 GPU", "rank 数、GPU 可见性、Xid、ECC、驱动", "nvidia-smi、dmesg、训练进程退出"],
            ["通信库", "NCCL_DEBUG、backend、网卡、rendezvous", "bootstrap timeout、IB/RoCE 初始化失败"],
            ["网络与性能", "链路、丢包、PFC/ECN、跨机拓扑、straggler", "单节点异常慢、其余 rank 等同一 rank"],
          ],
        },
        interview: {
          question: "loss 开始下降后，只有某一张卡报 NCCL timeout，为什么不能直接认定是网络坏了？",
          answer:
            "NCCL timeout 是等待症状，不一定是根因。可能是另一 rank 先出现 OOM、非法输入、collective 计数不一致或进程退出，导致这个 rank 在 barrier 上一直等；也可能是单卡 Xid、慢节点或链路抖动。必须先看所有 rank 的最早异常时间线，再看网络。",
        },
        pitfall:
          "不要把所有分布式问题都归因给 NCCL。NCCL 往往只是最后暴露症状的等待层，根因可能在数据、进程、GPU 或业务分支。",
        takeaway:
          "MoE 题答“路由 → dispatch/combine → All-to-All → 均衡与容量”；排障题答“范围 → 最早异常 → collective → 硬件网络 → 慢节点”。",
        sourceIds: ["deepseek-v3", "nccl-docs", "infra-305", "llm-notes"],
      },
      {
        id: "three-d-parallel",
        index: "2.6",
        title: "3D 并行、拓扑映射与并行方案选择",
        minutes: 25,
        level: "高频",
        summary:
          "3D 并行不是把 DP、TP、PP 三个缩写并排写出来，而是把模型形状、单卡显存、集群拓扑和通信频率放进一个约束求解器：通信最频繁的维度放得最近，通信最少的维度放得最远。",
        readings: [
          {
            heading: "三维如何乘出 World Size",
            body:
              "设数据并行 D、张量并行 T、流水线并行 P，则 D×T×P 为总 GPU 数（MoE 再叠加专家并行 E，序列/上下文并行再叠加 C）。TP 在同一层内高频 AllReduce，优先放单机 NVLink；PP 只在 stage 边界传激活，可跨机；DP/ZeRO 梯度同步或参数收集按 bucket 发生，适合跨机复制。Pipeline stage 内仍可包含 TP group，每个 stage 的不同 micro-batch 由 DP 副本或其他 rank 处理。",
            bullets: [
              "先保证单层能通过 TP 切开，再通过 PP 把总层数装进多机，最后用 DP 扩全局吞吐。",
              "拓扑映射要考虑每机 GPU 数、NVLink 域、NUMA、NIC rail 与交换机组，而不仅是 rank 数量。",
              "并行度越大不一定越快：通信、bubble、kernel 变小、checkpoint 重分片和故障域都会增加。",
            ],
          },
          {
            heading: "一个 70B 方案如何起稿",
            body:
              "假设 64×80GB、全量混合精度 Adam、70B 参数：静态训练状态总量约 16–20B×70B≈1.12–1.4TB。若 64 卡能把它完全均摊且没有复制，平均约 17.5–21.9GB/卡；但 TP/PP 会复制部分参数或状态，ZeRO/FSDP 分片、通信 bucket、workspace 和激活还会继续占显存，所以不能据此认为 DDP 就放得下。一个可讨论的拓扑是 TP=8、PP=2、DP=4（共 64 卡），或把 TP/PP 与 ZeRO-3/FSDP 组合，再通过 activation checkpointing、gradient accumulation 和必要时的 offload 把每卡峰值压到 80GB 以内；最终要用显存账本、通信、bubble 与 micro-batch 试跑验证。",
            bullets: [
              "方案必须声明：模型并行度、每卡权重/状态/激活账本、global batch、micro-batch、optimizer 与精度。",
              "用空跑或短步 benchmark 测扩展效率，再做 profiler；不靠纸面数字直接上大任务。",
              "并行度改变会让 checkpoint 的 shard 形状变化，恢复前要准备重分片计划。",
            ],
          },
        ],
        formula: {
          label: "总 GPU 与有效 batch",
          expression:
            "World = T × P × D_fw（EP 通常从 DP 组内切出）　；　D_data = D_fw / E　；　Global Batch ≈ Local Batch × D_data × GradAccum",
          note:
            "D_fw 是框架的 data-parallel size，已经包含被切成 EP 的组，不能再额外乘 E；只有真正处理不同数据副本的 D_data 进入 global batch。若框架把 EP 独立于 DP 定义，应先按该框架文档重新映射符号。",
        },
        table: {
          title: "并行维度的放置原则",
          headers: ["维度", "通信频率 / 消息", "优先拓扑"],
          rows: [
            ["TP / SP", "每层高频 AllReduce / AllGather", "同机 NVLink，尽量不跨机"],
            ["PP", "stage 边界点对点激活", "可跨机，关注均衡与 pipeline bubble"],
            ["DP / ZeRO", "按 bucket 的 AllReduce / Gather", "跨机扩吞吐，结合通信 overlap"],
            ["EP", "token All-to-All", "看专家数与横向网络，需拓扑感知"],
          ],
        },
        interview: {
          question: "为什么通常不把 TP=32 直接铺到 4 台机器，而常说“TP=8 + DP/PP 跨机”？",
          answer:
            "TP 每层都有多次集合通信，跨机后 IB/RoCE 的延迟、交换层级与拥塞会显著放大同步开销。单机 8 卡 NVLink 带宽远高于跨机网络，先把 TP 限制在机内，再用通信较少的 PP 或 DP 扩到多机，通常能得到更高扩展效率。",
        },
        pitfall:
          "不要背“70B 必须 TP=8、PP=8”；并行方案取决于卡数、显存、batch、网络与优化目标。",
        takeaway:
          "3D 并行回答的骨架：总卡数如何分解 → 每维切什么 → 通信落在哪 → 显存/batch/bubble 是否闭合。",
        sourceIds: ["megatron-paper", "nccl-docs", "infra-305", "career-roadmap"],
      },
      {
        id: "context-parallel",
        index: "2.7",
        title: "Sequence / Context Parallel 与长上下文训练",
        minutes: 24,
        level: "进阶",
        summary:
          "长上下文把问题从“参数放不下”变成“激活与 Attention 计算放不下”。Context Parallel 沿序列维切分 token，让每张卡只保存一段 Q 的激活，同时通过环形或全交换方式完成跨卡 Attention。",
        readings: [
          {
            heading: "Sequence Parallel 与 Context Parallel 的区别",
            body:
              "Sequence Parallel（SP）常与 TP 结合，把 LayerNorm、Dropout、残差等非矩阵乘区域沿序列维切，避免这些区域在每张 TP 卡重复保存激活；进入 Attention/MLP 前后再用 AllGather/ReduceScatter 转换布局。Context Parallel（CP）直接把长序列的 token 分到不同卡，每卡处理一段 Q，但每个 token 仍要看到其他卡的 K/V，因此需要 Ring Attention 或 All-to-All/Ulysses 式通信来交换 K/V 或 head。",
            bullets: [
              "SP 主要节省 TP 区域里的重复激活；CP 主要把 S×H 激活与长文 Attention 工作拆到更多卡。",
              "Ring Attention 让 K/V tile 在环上流转，每张卡累计局部 Attention，并将通信与计算重叠；通信量与 S×d 而非 S² 有关。",
              "长文训练还要处理 causal mask、位置编码外推、负载均衡与数据长度分布；不是所有样本都 equal length。",
            ],
          },
          {
            heading: "长上下文开销为什么是双账本",
            body:
              "KV Cache 与多数激活随 S 线性增长；Attention score 的计算量随 S²d 增长，若实现保存 N×N 中间矩阵，中间显存也随 S² 增长。FlashAttention 消除中间矩阵但无法消除 S² 计算；CP/Ring 把计算分布到更多卡但引入跨卡依赖；稀疏/滑窗 Attention 改变可见范围，属于模型算法取舍而非纯系统加速。",
            bullets: [
              "训练阶段常见组合：FSDP/ZeRO + TP/SP + CP + activation checkpointing。",
              "推理阶段长上下文的主要压力在 KV 显存与 Decode 读取，Prefill 则更受 S² 计算与 TTFT 影响。",
              "benchmark 要覆盖 needle-in-a-haystack、跨段落推理、代码长文件与位置鲁棒，而不是只测 loss。",
            ],
          },
        ],
        table: {
          title: "长上下文系统技术对比",
          headers: ["技术", "切分 / 改变什么", "主要收益与代价"],
          rows: [
            ["SP", "非矩阵乘区域的序列激活", "减少 TP 激活重复；引入布局转换通信"],
            ["CP", "序列 token 分给不同 rank", "扩长序列上限；Attention 跨卡通信复杂"],
            ["Ring Attention", "K/V tile 环上传递", "可重叠通信；实现与 causal 调度复杂"],
            ["FlashAttention", "消除 S×S HBM 中间量", "省 IO/显存；计算仍 O(S²d)"],
          ],
        },
        interview: {
          question: "128K 训练时，为什么单靠 FlashAttention 往往还不够？",
          answer:
            "FlashAttention 解决的是 Attention 中间矩阵的 HBM 读写和显存峰值，不消除 Q/K/V 投影、MLP、归一化等随 S 增长的激活，也不降低 Attention 的 S² 计算量。因此长序列仍可能需要 SP/CP/Ring 扩并行、activation checkpointing 与长度采样策略。",
        },
        pitfall:
          "不要把 Sequence Parallel 和 Context Parallel 当同义词；前者多服务 TP 布局，后者是沿上下文维扩展模型并行。",
        takeaway:
          "长上下文的回答分四层：位置外推、Attention 计算、激活/KV 显存、跨卡并行与通信。",
        sourceIds: ["infra-305", "llm-notes", "aiinfraguide", "flashattention"],
      },
      {
        id: "rlhf-infra",
        index: "2.8",
        title: "RLHF / GRPO 训练系统：多模型协同与 Rollout",
        minutes: 26,
        level: "进阶",
        summary:
          "RLHF 不是一次普通的反向传播。以 PPO 为例，系统同时持有 Actor、Reference、Reward、Critic（或多份分片），先生成 rollout，再计算奖励、优势与多个 loss，最后更新 Actor/Critic；GRPO 去掉 Critic，用组内相对奖励降低状态压力，但 rollout 仍是主要瓶颈。",
        readings: [
          {
            heading: "PPO 的模型与数据流",
            body:
              "Actor 根据 prompt 自回归生成 response；Reference 提供 KL 约束，防止策略偏离 SFT 模型太远；Reward Model 给整段 response 打分；Critic 估计每个 token 的 value，用于 GAE 优势。训练时把 rollout 的 token、logprob、mask、reward、advantage 打包，多次 epoch 更新 Actor/Critic，同时监控 ratio clipping、entropy、KL、clip fraction 与 reward hacking。",
            bullets: [
              "权重管理是核心：Actor、Reference、Reward、Critic 不一定要同时全量驻留；可 offload、共享主干、分阶段换入或做 colocate。",
              "Rollout 自回归生成长且 memory-bound，常使用 vLLM/SGLang 等推理引擎；训练阶段又是 compute-bound，形成典型的训推切换。",
              "生成完的 token 数量决定后续训练工作量；长 CoT/推理模型会显著放大 rollout 时间、KV 显存与存储。",
            ],
          },
          {
            heading: "GRPO 与训推共置",
            body:
              "GRPO 对同一 prompt 生成一组 G 个回答，用组内 reward 的均值/标准差构造相对优势，不再训练单独的 Critic。这减少一份模型状态与 value loss，但一次 rollout 变成 G 条序列，负载与 KV 容量更大。Colocate 方案让推理引擎与训练进程分时共享 GPU，通过 sleep/wake、权重同步、显存 pool 复用和 offload 降低空卡，但切换期间要保证 NCCL/进程组与权重版本一致。",
            bullets: [
              "训练侧要考虑多模型并行度不同、权重广播、optimizer step 后推理权重热更新与旧权重清理。",
              "推理引擎的 continuous batching 与 PPO 需要完整序列 logprob/attention mask，接口比普通生成更复杂。",
              "监控：rollout 吞吐、生成长度分布、reward 方差、KL、clip fraction、Actor/Critic loss、有效训练占比。",
            ],
          },
        ],
        table: {
          title: "PPO 与 GRPO 的系统视角",
          headers: ["维度", "PPO", "GRPO"],
          rows: [
            ["模型状态", "Actor + Reference + Reward + Critic", "Actor + Reference + Reward（无独立 Critic）"],
            ["Rollout 形态", "每 prompt 生成样本，可配不同 G", "每 prompt 一组 G 个回答做相对优势"],
            ["显存压力", "Critic 与 value 网络增加状态", "省 Critic，但 group 生成扩大并发"],
            ["核心瓶颈", "rollout、权重切换、多模型编排", "组生成/KV 容量与长序列 rollout"],
          ],
        },
        interview: {
          question: "为什么 RLHF 集群的 GPU 利用率可能很难像预训练那样接近满载？",
          answer:
            "系统在自回归 rollout（偏 memory-bound/串行）与策略更新（偏 compute-bound/并行）之间交替，还要在 Actor、Reference、Reward、Critic 之间换权重、做 offload 与同步；生成长度不均、长尾样本会拖慢 barrier。Colocate 与异步流水能提高利用率，但增加版本一致性与复杂性。",
        },
        pitfall:
          "不要把 RLHF 说成“多跑一个 loss”；它是多模型、多阶段、训推混合的完整分布式系统。",
        takeaway:
          "RLHF Infra 的主线：模型角色与权重生命周期、rollout 生成、优势/奖励计算、训推切换、显存与版本一致性。",
        sourceIds: ["llm-notes", "aigc-book", "infra-305", "vllm-docs"],
      },
      {
        id: "optimizer-scaling",
        index: "2.9",
        title: "优化器、学习率缩放、Loss Spike 与数据配比",
        minutes: 23,
        level: "核心",
        summary:
          "分布式训练把 batch 放大后，优化器状态、学习率、warmup、梯度裁剪和数据配比会一起改变训练动力学。很多“训练不稳”不是硬件故障，而是数值、batch 与数据分布共同作用。",
        readings: [
          {
            heading: "AdamW、梯度裁剪与显存",
            body:
              "AdamW 为每个参数维护一阶/二阶动量并做解耦 weight decay。大模型中，FP32 主权重、两份动量和梯度使静态状态达到 16B/参数以上；AdamW 的 eps、β、weight decay 与梯度裁剪阈值要和精度、batch 匹配。Global gradient norm clipping 先聚合所有参数/所有 rank 的平方和，再按全局 norm 缩放；实现必须做跨 rank reduce，不能每卡各自 clip。",
            bullets: [
              "梯度累积只改变更新频率；优化器 step 时的 global batch = local batch × DP × accum。",
              "ZeRO/FSDP 下每个参数 shard 更新自己的优化器状态，clip 需要全局范数广播后再 local 缩放。",
              "Adam 状态可低精度存储以省显存，但会引入数值误差；是否可行要看任务与训练曲线。",
            ],
          },
          {
            heading: "大 batch 学习率与稳定性",
            body:
              "增大 batch 会降低梯度噪声，理论上可在一定范围内线性放大学习率并加 warmup，但超过 critical batch size 后收益递减，且模型规模、优化器、dropout、数据去重都会改变最优值。常见做法是 linear/sqrt scaling、warmup 后 cosine decay；实际以 loss、grad norm、update norm 和验证集为准，不能只套公式。",
            bullets: [
              "Loss spike 先分数据、数值与系统：异常样本/重复、FP16 溢出、过大 LR、attention logits 爆炸、MoE 路由塌缩、坏梯度与 checkpoint 恢复不一致。",
              "常用缓解：skip bad batch、lower LR、grad clip、z-loss、qk norm、embedding norm、BF16、优化器 eps 调整与回滚到健康 checkpoint。",
              "数据配比与去重决定长期稳定性；同一污染样本被重复采样会放大梯度方向，不能只靠 loss smoothing。",
            ],
          },
        ],
        formula: {
          label: "梯度全局裁剪",
          expression:
            "||g||₂ = sqrt(Σ_all_params g_i²)　；　g ← g × min(1, clip / ||g||₂)",
          note:
            "分布式训练里的范数必须跨所有参数 shard 和 rank 聚合，再统一缩放。",
        },
        interview: {
          question: "训练扩到 1024 卡后把 local batch 保持不变，global batch 变大 64 倍，为什么不能只把学习率乘 64？",
          answer:
            "梯度噪声下降与 batch 收益存在临界点，线性缩放只在有限区间成立；过大 LR 会增加 loss spike、参数更新不稳定与泛化下降。同时 global batch 是否真的等于数据并行倍率、梯度累积如何设置都要核对。通常配合 warmup、sqrt scaling 或重新搜索 LR，并观察 grad/update norm。",
        },
        pitfall:
          "不要把 loss spike 都归因给硬件，也不要无脑 skip 所有 spike；先保留数据 id、step、grad norm 和数值状态做归因。",
        takeaway:
          "优化器题的核心是状态/显存、batch 与 LR 动力学、全局梯度裁剪以及异常样本/数值的可观测性。",
        sourceIds: ["zero-paper", "deepspeed-docs", "llm-notes", "career-roadmap"],
      },
      {
        id: "sharded-checkpoint",
        index: "2.10",
        title: "Sharded Checkpoint、重分片与断点一致性",
        minutes: 22,
        level: "核心",
        summary:
          "大规模训练的 checkpoint 不是把模型 `.pt` 扔到磁盘。它要在 TP/PP/DP/ZeRO 多个分片组之间拼接，保存优化器与数据进度，并以低停顿、可验证、可重分片的方式提交。",
        readings: [
          {
            heading: "Checkpoint 里必须有什么",
            body:
              "完整恢复需要 model/optimizer shard、LR scheduler、gradient scaler、global step、RNG、数据 sampler 位置与各 rank 配置。Safetensors 等格式常存推理权重，但训练恢复还需要框架原生分布式 checkpoint（如 PyTorch DCP、DeepSpeed/FSDP sharded state）。保存时必须记录并行世界大小、TP/PP/DP 切分、参数映射与版本，不能只记录 tensor 名字。",
            bullets: [
              "DP/ZeRO 分片按参数张量切；TP 切列/行矩阵；PP 按层段。合并时需要按原模型定义重建。",
              "保存与恢复都可使用“collective 写入各 shard → 汇总 metadata → 写完整 marker → 原子发布 manifest”的提交协议。",
              "同步 checkpoint 会让所有 GPU 停住；异步方式把 GPU tensor 先拷到 CPU/pinned memory，再后台写盘，代价是宿主内存峰值。",
            ],
          },
          {
            heading: "什么时候需要重分片",
            body:
              "从 64 卡恢复到 128 卡、从 TP=8/PP=2 改成 TP=4/PP=4，或者从 ZeRO-3 改为 FSDP，都需要把旧 world 的参数/优化器 shard 重新映射到新拓扑。重分片可以在线用分布式张量加载完成，也可先离线合并为完整 checkpoint 再按新并行度切；前者省磁盘与时间，但实现复杂、要校验每个 shard 的覆盖范围。",
            bullets: [
              "恢复后应做 checksum、参数抽样、前向 loss 对比与单个 optimizer step 对照，确认没有重复/遗漏 rank。",
              "保存间隔按 MTBF、写入时长、恢复时长与存储成本调优；过于频繁会让 checkpoint 开销主导训练。",
              "低优先级任务抢占前应走同一提交协议，避免“最后一次快照不完整”导致从头开始。",
            ],
          },
        ],
        table: {
          title: "Checkpoint 分层",
          headers: ["产物", "保存内容", "典型用途"],
          rows: [
            ["推理权重", "model tensors、config、tokenizer", "部署与评测；不含优化器状态"],
            ["训练状态", "model + optimizer + scheduler + scaler + RNG", "精确断点续训"],
            ["数据状态", "sampler epoch/step、shuffle seed、跳过样本", "避免重复/遗漏数据"],
            ["元数据", "并行度、shard map、版本、checksum/manifest", "重分片、校验与可追溯"],
          ],
        },
        interview: {
          question: "为什么异步 checkpoint 并不能让保存“完全免费”？",
          answer:
            "GPU 先要把参数/状态拷贝到 CPU/pinned memory，这一步可能阻塞 stream 并占用大量主机内存；后台写盘会争用存储、CPU 与网络。若下一个 checkpoint 到来前还没完成，就需要双缓冲、限速或丢弃/延长间隔。它减少的是 GPU 等盘时间，不是零成本。",
        },
        pitfall:
          "不要只说“用 safetensors 保存权重”就认为训练可恢复；优化器、scheduler、RNG、数据进度与并行元数据缺一不可。",
        takeaway:
          "Checkpoint 的完整答案：存什么 → 如何提交 → 如何校验 → 拓扑变化如何重分片 → 故障/抢占后如何精确恢复。",
        sourceIds: ["fsdp-docs", "deepspeed-docs", "infra-305", "ray-docs"],
      },
    ],
  },
  {
    id: "week-3",
    week: "W03",
    title: "推理：让 GPU 不闲",
    subtitle: "PagedAttention → 调度 → 量化 → PD → 引擎 / 压测 / 端侧",
    theme: "推理系统",
    outcome:
      "能解释 vLLM 调度器的核心状态与瓶颈，比较量化、缓存复用、投机解码、PD 分离的收益与代价，并把吞吐目标换算成显存、并发、副本数与 SLO。",
    chapters: [
      {
        id: "paged-attention",
        index: "3.1",
        title: "PagedAttention 与 vLLM 的显存管理",
        minutes: 24,
        level: "高频",
        summary:
          "vLLM 的第一性突破不是“Attention 公式更快”，而是像操作系统管理虚拟内存一样管理 KV Cache：把序列切成逻辑块，再映射到不连续的物理块，从而让更多请求同时驻留 GPU。",
        readings: [
          {
            heading: "连续预分配为什么浪费",
            body:
              "传统实现往往按最大输出长度为每条请求预留一段连续 KV 空间。真实生成长度未知，造成两类碎片：内部碎片是预留了但没用到；外部碎片是显存空闲总量足够，却拼不出足够长的连续区间。长度分布越分散、并发越高，浪费越严重，调度器只能降低并发或少开 batch。",
            bullets: [
              "PagedAttention 将 KV Cache 按固定 token 数切成 block，默认常见 16 token/block。",
              "每个序列保存 block table，把逻辑块号映射到物理块号；物理块不需要连续。",
              "显存池按 block 分配，序列增长时只需再拿一个物理块；请求完成后整块立即回收给其他序列。",
            ],
          },
          {
            heading: "从 Block Table 到共享前缀",
            body:
              "Attention kernel 在计算时读取 block table，按逻辑顺序 gather 各物理块的 K/V。因为一个 block 可以记录引用计数被多个序列共享，相同前缀无需复制多份；当一条序列要写入共享块时，再执行 copy-on-write 分配私有块。Prefix Cache 则把这种块级共享扩展为可跨请求检索的缓存索引。",
            bullets: [
              "分页降低外部碎片，但每条序列最后一块仍可能有内部碎片；benchmark 要看平均 waste rate。",
              "非连续访存与页表/索引维护增加 kernel 复杂度，PagedAttention 的实现需要针对 GPU 合并访问专门设计。",
              "KV 不足时调度器可抢占序列：释放其块，稍后从已生成 token 重算或换出；代价是额外 Prefill。",
            ],
          },
        ],
        table: {
          title: "连续预留与分页 KV 管理对比",
          headers: ["维度", "连续预分配", "PagedAttention"],
          rows: [
            ["空间形态", "每个序列一段连续最大长度", "逻辑块 → 不连续物理块"],
            ["碎片", "内部 + 外部碎片明显", "外部碎片基本消除，最后块仍有内部碎片"],
            ["共享复用", "较难跨请求共享", "引用计数、copy-on-write、前缀共享"],
            ["代价", "管理简单、访存连续", "页表维护与 gather kernel 更复杂"],
          ],
        },
        interview: {
          question: "PagedAttention 为什么能提升吞吐？它直接让单个 Attention 计算变快了吗？",
          answer:
            "它首先提高显存利用率，使同一时刻能容纳更多活跃序列，进而让 continuous batching 的 batch 更大、共享权重读取更充分，所以端到端吞吐上升。单个 Attention 的数学量没有减少；分页还引入查表与非连续访存，单算子未必更快。",
        },
        pitfall:
          "不要说分页完全消灭碎片，也不要把 PagedAttention 与 Prefix Cache 当成同一层：前者是显存块管理机制，后者是跨请求复用前缀的缓存策略。",
        takeaway:
          "画图时一定画出 sequence → block table → physical KV blocks → Attention kernel 的完整链路。",
        sourceIds: ["paged-attention", "vllm-docs", "llm-notes"],
      },
      {
        id: "continuous-batching",
        index: "3.2",
        title: "Continuous Batching、Chunked Prefill 与 SLO",
        minutes: 23,
        level: "高频",
        summary:
          "LLM 服务不能按“整批请求同进同出”调度，因为每条序列的输出长度事先未知。Continuous batching 在每一次 Decode iteration 重新组批，Chunked Prefill 再把超长 Prefill 切片，核心目标是在 TTFT、TPOT 与 goodput 之间做实时权衡。",
        readings: [
          {
            heading: "Iteration-level 调度",
            body:
              "Static batching 等一批请求凑齐，再等批内最长序列结束，短请求完成后槽位空转。Continuous batching 把调度粒度降到每个 iteration：这一轮 decode 结束后，已完成的序列立即退出，等待队列里的新请求可立即加入；新请求先做 Prefill，再进入 Decode 集合。一个 batch 的组成每轮都会变化，所以也叫 iteration-level scheduling。",
            bullets: [
              "Token budget 常由调度器配置，例如每轮最多处理 2048 或 4096 token，不能只按“请求条数”计。",
              "Mixed batch 可让 Decode token 与 Chunked Prefill token 共存，但 Prefill 太大会抬高同轮其他请求的 TPOT。",
              "当 KV 显存不足，调度器会 preempt 某些序列；选择谁被抢占要看公平性、请求优先级与重算成本。",
            ],
          },
          {
            heading: "为什么只看吞吐会做错优化",
            body:
              "TTFT 是从请求到达到首 token 的时间，主要受排队与 Prefill 影响；TPOT 是相邻输出 token 的间隔，受每轮 Decode 调度影响；端到端延迟还包含生成全部输出。Goodput 只统计同时满足 TTFT、TPOT 与错误率 SLO 的有效吞吐。把 batch 拉大可能提高 token/s，却使 P99 TPOT 超标，对交互产品并不划算。",
            bullets: [
              "长 prompt 整段 Prefill 会独占一轮或数轮资源，Chunked Prefill 用更平滑的切片保护正在 Decode 的请求。",
              "Chunked Prefill 不会减少总 Prefill 计算，它改变的是延迟分布与调度公平性。",
              "压测必须模拟真实输入/输出长度、到达过程、并发、取消、缓存命中与长尾，而不是固定 128 token。",
            ],
          },
        ],
        formula: {
          label: "服务容量粗算",
          expression:
            "Goodput = 满足 TTFT / TPOT / 错误率 SLO 的 token 数 ÷ 时间",
          note:
            "另可用 Little's Law 粗估：并发 ≈ 请求到达率 × 平均驻留时间；生成式服务最好按 Prefill、排队、Decode 分段建模。",
        },
        interview: {
          question: "Batch 从 64 加到 128 后吞吐涨了 25%，但 P99 TPOT 从 45ms 涨到 110ms，应该怎么判断是否上线？",
          answer:
            "先看业务 SLO 与请求长度分布，以及 goodput 是否真正上升。TPOT 超标会直接损害流式体验，即使 GPU token/s 更高也可能不可用。可以缩小最大 token budget、对长 Prefill 切片、拆出优先级队列或只对离线/低优先级流量启用更大 batch。",
        },
        pitfall:
          "不要把 Continuous Batching 等同于“动态 batch size”；关键是每个 Decode iteration 都能加入新请求、移除已完成请求。",
        takeaway:
          "调度器题必须同时出现 Token budget、KV blocks、Prefill/Decode 混批、抢占与 SLO，否则只是背概念。",
        sourceIds: ["orca-paper", "vllm-docs", "llm-system-design"],
      },
      {
        id: "prefix-speculative",
        index: "3.3",
        title: "Prefix Cache 与投机解码",
        minutes: 22,
        level: "进阶",
        summary:
          "这两个优化都用“额外的小成本”换“少做重复或串行工作”：Prefix Cache 复用已经算过的共同前缀，投机解码用便宜的小模型/树搜索先猜多个 token，再让大模型一次并行验证。",
        readings: [
          {
            heading: "Prefix Cache / RadixAttention",
            body:
              "系统用 token 前缀构建 hash 链或 radix tree，叶子/节点映射到已计算的 KV blocks。新请求到达时，沿前缀查找最长可复用块；命中部分直接把物理块挂到自己的 block table，再从分歧 token 之后开始 Prefill。缓存键必须包含模型版本、tokenizer、LoRA/adapter、位置与采样无关的上下文信息，避免错误复用。",
            bullets: [
              "收益 ≈ 命中 token 数 × 每 token Prefill 成本；固定 system prompt、few-shot、多轮对话收益最大。",
              "缓存淘汰要平衡 LRU、块大小与长上下文占位；命中率不是唯一指标，还要看节省的算力与驱逐造成的抖动。",
              "多租户共享要考虑缓存污染、访问模式侧信道和合规边界；敏感租户应隔离或禁用跨租户共享。",
            ],
          },
          {
            heading: "Speculative Decoding 的接受与拒绝",
            body:
              "Draft model（或 n-gram、Medusa/EAGLE 等 draft head）先连续提出 k 个候选 token；目标模型一轮并行前向计算这 k 个位置的条件分布，再按接受规则逐个接受候选。拒绝后，用目标分布与 draft 分布的修正 residual 采样下一 token，从而保持目标模型的输出分布不变。",
            bullets: [
              "加速来自“一次大模型前向验证多个位置”，把原本 k 次 memory-bound 串行 Decode 并行化。",
              "接受率越高、draft 越便宜、目标模型 batch 越小，收益越明显；高并发使目标模型进入 compute-bound 后，额外验证计算可能抵消收益。",
              "贪心解码可直接比较 token；随机采样必须按概率比接受，并从归一化后的 residual 分布采样，否则输出分布有偏。",
            ],
          },
        ],
        formula: {
          label: "投机解码的直觉上界",
          expression:
            "Speedup ≈ E[每轮接受 token 数] × T_target_single_token / T_round(draft + verify)",
          note:
            "分子与分母都以时间为量纲。T_target_single_token 是目标模型正常单 token 步时，T_round 是一轮 draft+verify 的时间；接受率与 batch 形态决定收益。",
        },
        interview: {
          question: "为什么投机解码在低并发长输出时更容易加速，在高并发大 batch 下反而可能变慢？",
          answer:
            "低并发 Decode 主要受权重读取带宽限制，多验证几个位置几乎不增加权重读取，却增加每轮有效 token，因此容易加速。高并发大 batch 已把 GPU 推向 compute-bound，验证更多 token 会增加矩阵计算，而草稿与拒绝回退也有成本，整体收益就会下降甚至变负。",
        },
        pitfall:
          "不要忽略随机采样下的分布修正，也不要把 Prefix Cache 说成“按字符串前缀匹配”；必须按 token 与模型状态匹配。",
        takeaway:
          "Prefix Cache 省重复 Prefill，投机解码省串行 Decode；两者作用在不同阶段，可同时使用但都要独立评估。",
        sourceIds: ["vllm-docs", "sglang", "infra-why", "llm-notes"],
      },
      {
        id: "quantization",
        index: "3.4",
        title: "量化：从权重量化到 FP8 与 KV Cache",
        minutes: 25,
        level: "高频",
        summary:
          "量化的收益不是“把数字改小”本身，而是减少权重/KV 的显存与带宽，并在硬件支持时使用更低比特的 Tensor Core。方法选择取决于量化对象、精度容忍、校准数据和 kernel 是否真正消费低比特。",
        readings: [
          {
            heading: "先分清量化对象与精度格式",
            body:
              "Weight-only INT4（W4A16）把权重压低，激活仍为 FP16/BF16，主要降低 Decode 权重读取，时延收益直接；W8A8 连激活也量化，可走 INT8 Tensor Core 提高计算吞吐，但 Activation 的离群值使校准更难。KV Cache 量化减少长上下文显存与读取，风险集中在 K 的通道离群值和 attention logits 误差累积。",
            bullets: [
              "PTQ 在训练后用量化校准集统计范围；QAT 用伪量化在训练中学习补偿，成本高但可保精度。",
              "粒度从 per-tensor 到 per-channel / per-group 更细通常更准，但 scale 元数据与 kernel 实现更复杂。",
              "FP8 E4M3 尾数多、精度高但范围小；E5M2 指数多、范围大但更粗。训练常保留高精度主权重、累加与关键归一化/softmax。",
            ],
          },
          {
            heading: "GPTQ、AWQ 与 SmoothQuant 分别在修什么",
            body:
              "GPTQ 从二阶近似出发，逐列量化并用校准激活的 Hessian/逆 Hessian 信息补偿已量化误差；AWQ 观察到少量显著权重通道更重要，依据激活幅度做通道级缩放来保护它们，降低搜索成本。SmoothQuant 利用线性层等价变换，把激活离群值迁移到更容易量化的权重上，是 W8A8 常见的平滑步骤。",
            bullets: [
              "W4A16 只有 kernel 原生把反量化与 GEMM 融合，才能把权重带宽收益变成实际延迟；否则可能只是省显存。",
              "量化评测至少包含 PPL、任务基准、长上下文、代码/数学、极端输入和不同 batch；短 prompt PPL 不是充分证据。",
              "KV Cache 低比特若 kernel 不原生支持低比特 Attention，可能省显存却不省读取字节。",
            ],
          },
        ],
        table: {
          title: "四类量化方法速查",
          headers: ["方法 / 格式", "量化什么", "收益与主要风险"],
          rows: [
            ["GPTQ", "权重 INT4，常配 A16", "二阶误差补偿；校准与 kernel 依赖强"],
            ["AWQ", "权重 INT4，常配 A16", "保护显著通道；任务退化仍需评测"],
            ["SmoothQuant", "等价缩放后 W8A8", "迁移激活离群值；超大 outlier 仍可能失效"],
            ["FP8 / KV INT8", "权重/激活或历史 K/V", "原生硬件吞吐/带宽收益；缩放、溢出与长文掉点"],
          ],
        },
        interview: {
          question: "把一个 7B 模型从 FP16 权重量化到 INT4，为什么高 batch 下未必提速 4 倍？",
          answer:
            "低 batch Decode 主要受权重读取限制，权重字节降到约 1/4，理论下界也显著下降；但高 batch 下计算逐渐占主导，INT4 权重仍要反量化、少量 scale 元数据会增加访存，且 A16 GEMM 的算力屋顶并未变成 4 倍 FP16。实际收益还受 kernel 效率、KV 读取和调度影响。",
        },
        pitfall:
          "不要把 W4A16、W8A8 与 KV Cache 量化混成一个“INT4 模型”；三者的量化对象、kernel 和误差模型完全不同。",
        takeaway:
          "量化题的完整答案是：量化谁 → 多少 bit → 如何缩放/校准 → 哪个 kernel 消费 → 在什么 batch/任务上测到了什么。",
        sourceIds: ["llm-notes", "vllm-docs", "deepseek-v3", "infra-305"],
      },
      {
        id: "pd-serving-design",
        index: "3.5",
        title: "PD 分离与在线推理容量设计",
        minutes: 26,
        level: "高频",
        summary:
          "PD 分离把 Prefill 与 Decode 放到不同资源池，解决两阶段 SLO 与资源形态冲突；但真正的系统设计题从架构图开始，最后必须落到副本数、显存预算、TTFT/TPOT、路由、降级与压测方法。",
        readings: [
          {
            heading: "为什么把 Prefill 与 Decode 分池",
            body:
              "Prefill 由大矩阵乘主导，追求高算力利用率与低 TTFT；Decode 由权重/KV 读取主导，追求大显存、大 batch 与稳定 TPOT。混部时，一个 32K 长 Prefill 可能阻塞同卡 Decode，造成所有在线请求尾延迟抖动。PD 分离让 Prefill Pool 与 Decode Pool 独立扩缩容、选择不同并行与量化策略，并在 Pool 间传输 KV Cache。",
            bullets: [
              "代价是 KV 传输延迟与网络占用、两池资源不能完全共享、Prefill/Decode 副本必须匹配 KV layout 与模型版本。",
              "长 prompt、长输出、强 TTFT/TPOT SLO 时 PD 分离更可能有收益；短请求、低负载时本地混部可能更高效。",
              "若 KV transfer 的固定延迟已经超过混部排队节省，分离反而拖慢 TTFT。",
            ],
          },
          {
            heading: "把 100 QPS 设计题算成数字",
            body:
              "先问清输入/输出长度分布、峰值与均值、模型精度、上下文上限和多模型比例。以 7B FP16、平均输入 2K、输出 500 为例：权重约 14GB，剩余显存要容纳 KV 峰值与 workspace；每条序列 KV = 2 × S × L × H_kv × d_head × bytes。通过压测得到单副本在 SLO 下的 goodput g，再按峰值所需 token/s 与 N+1 冗余计算副本，而不是用理论峰值直接除 QPS。",
            bullets: [
              "副本数 ≈ 峰值所需有效吞吐 ÷ 单副本 SLO 有效吞吐；还要检查 KV 并发上限与冷启动。",
              "高频模型常驻、长尾模型池化或按需冷启动；路由层同时做鉴权、限流、排队、灰度、降级和取消。",
              "扩展路径：先在单副本内调 batching/缓存/量化，再扩副本；当 SLO 被阶段互相干扰时再考虑 PD 分离。",
              "10× 流量与输入长度翻倍时，先重算 KV 与 Prefill FLOPs，再决定扩 Prefill、扩 Decode 还是拆模型路由。",
            ],
          },
        ],
        formula: {
          label: "推理容量设计的最小闭环",
          expression:
            "副本数 ≈ Peak Effective Tokens/s ÷ Per-Replica Goodput　；　显存 = 权重 + KV 峰值 + Workspace",
          note:
            "QPS 要通过输入/输出长度分布转成 Prefill 与 Decode token 流量；不要直接把 QPS 当 GPU 需求。",
        },
        interview: {
          question: "设计 7B 在线推理服务，100 QPS、输入 2K、输出 500、TTFT < 1s、P99 TPOT < 80ms，你会先问什么？",
          answer:
            "先问峰值/均值比、长度分布、上下文上限、输出最大长度、流式取消、模型精度、多模型占比、可用 GPU 与预算。随后算每个请求的 Prefill token 量与 Decode token 量，做单副本压测得到 SLO 内 goodput，再算副本与 KV 并发；架构上补网关、队列、PagedAttention/continuous batching、Prefix Cache、量化评估、灰度与降级。",
        },
        pitfall:
          "系统设计最常见的失分不是没画 K8s，而是没有长度分布、公式和单副本压测口径。",
        takeaway:
          "把 PD 分离放在“混部压测证明阶段互相干扰”之后；先算账、再画架构、最后说明什么证据会让你上 PD。",
        sourceIds: ["vllm-docs", "llm-system-design", "ai-system-design", "paged-attention"],
      },
      {
        id: "engine-ecosystem",
        index: "3.6",
        title: "vLLM、SGLang、TensorRT-LLM 与 Triton Server 怎么选",
        minutes: 25,
        level: "核心",
        summary:
          "推理框架没有“绝对最快”，只有对模型结构、硬件、负载形态与团队的匹配。vLLM/SGLang 偏通用 GPU 服务与调度创新，TensorRT-LLM 深度绑定 NVIDIA 编译与 kernel，Triton Server 强在通用模型服务与多框架编排。",
        readings: [
          {
            heading: "四条技术路线",
            body:
              "vLLM 以 PagedAttention、continuous batching、Prefix Cache 与 OpenAI 兼容服务为入口，插件式支持 Hugging Face 模型与多种量化；SGLang 强调 RadixAttention、结构化输出与高吞吐运行时；TensorRT-LLM 通过图/算子融合、NVIDIA 专属 kernel、in-flight batching 与量化栈压榨硬件；Triton Inference Server 是模型服务器/编排层，支持多 backend、dynamic batching 与监控，可把 TensorRT-LLM、ONNX、Python 等模型放到统一服务接口下。",
            bullets: [
              "模型覆盖速度、编译时间、量化支持、KV 管理、分布式 TP/PP、结构化生成、多模态与可观测性要逐项列表比较。",
              "“支持某量化”不等于该模型/GPU/TP 组合的原生高性能 kernel 已成熟；有时需要等上游或自写插件。",
              "llama.cpp 适合端侧/CPU/低资源 GGUF；TGI 擅长标准 HF 生成服务；ONNX Runtime 适合图冻结与跨平台部署。",
            ],
          },
          {
            heading: "如何做可解释的选型",
            body:
              "先固定 workload：模型家族、输入输出长度分布、并发、精度、SLO、GPU 型号、是否需要多模型/多租户/结构化输出。然后用同一评测集和相同参数跑 baseline，比较 TTFT/TPOT、goodput、显存峰值、启动时间、错误率、可观测性与运维成本。不要把厂商 benchmark 的“单卡吞吐”直接等同于自己业务场景。",
            bullets: [
              "编译型方案启动慢但可能在高负载跑得更稳；解释型/通用方案模型上新快、迭代灵活。",
              "引擎内的 Prefix Cache、chunked prefill、speculative、quantization 与 expert parallel 成熟度差异很大，要按版本核实。",
              "选型文档应包含：候选、硬约束、打分维度、测试命令、原始数据、已知不支持项与回退方案。",
            ],
          },
        ],
        table: {
          title: "主流推理技术定位",
          headers: ["方案", "技术强项", "更适合 / 注意"],
          rows: [
            ["vLLM", "PagedAttention、调度、通用模型与社区生态", "通用 GPU 服务；版本/模型覆盖需验证"],
            ["SGLang", "RadixAttention、结构化生成、运行时优化", "高吞吐与复杂生成程序；生态相对新"],
            ["TensorRT-LLM", "NVIDIA kernel、融合、量化、in-flight batching", "NVIDIA 生产极限优化；编译与平台绑定"],
            ["Triton Server", "多 backend 模型服务、BLS、ensemble", "统一模型服务；LLM 调度能力取决于后端"],
            ["llama.cpp / GGUF", "CPU/端侧、低比特、轻量部署", "边缘与本地；集群服务能力有限"],
          ],
        },
        interview: {
          question: "团队要在 8×H100 上服务 3 个模型，要求 OpenAI 兼容、可灰度、能快速上新品，你会怎么选？",
          answer:
            "先确认模型是否都被候选引擎完整支持，以及是否真的需要单引擎装下多模型。若新品迭代快，优先通用服务引擎 + 统一网关做多副本/模型路由；对核心高流量模型可单独用编译型/专用后端压榨吞吐。无论选哪个，都需要统一 benchmark、灰度、指标与回滚，避免被单一后端锁定却没有业务收益。",
        },
        pitfall:
          "不要用“vLLM 一定比 TensorRT-LLM 慢/快”这种脱离模型、GPU、batch 与版本的结论。",
        takeaway:
          "选型回答必须从 workload 与约束出发，给硬件/模型支持、性能、启动、可观测、生态与回退证据。",
        sourceIds: ["vllm-docs", "sglang", "tensorrt-llm", "triton-server"],
      },
      {
        id: "moe-inference",
        index: "3.7",
        title: "MoE 推理：稀疏激活、专家并行与负载不均衡",
        minutes: 24,
        level: "高频",
        summary:
          "MoE 推理同时拥有“总参数巨大”和“每 token 只激活少量专家”两个事实：显存必须装下所有专家，计算与带宽却只走 top-k 路径。难点在于路由不均、All-to-All、分组 GEMM 和低 batch 下专家权重读取。",
        readings: [
          {
            heading: "从 Router 到 Grouped GEMM",
            body:
              "输入 hidden state 先经过 router 得到每个专家的 logits，取 top-k 并 softmax/加权。若专家都在同卡，可按 expert 分桶做 grouped GEMM；若用 Expert Parallel，则先 dispatch token 到专家所在 rank，计算后 combine 回原 rank。capacity factor 决定每个专家可接多少 token；超出部分可能被丢弃，因此容量与负载分布会影响质量与吞吐。",
            bullets: [
              "低 batch 时每个被激活专家仍要读取整套专家权重，稀疏激活的“省算力”不一定转化为低延迟。",
              "高 batch 时专家接收更多 token，GEMM 更饱满；All-to-All 与负载不均成为主要瓶颈。",
              "Shared expert / fine-grained expert / 节点限制路由可以减少通信或稳定质量；DeepSeek-V3 是无辅助损失偏置与细粒度专家的代表。",
            ],
          },
          {
            heading: "如何做 MoE 并行放置",
            body:
              "TP 可以切每个专家的矩阵，EP 则把不同专家放不同卡；两者可组合。显存估算要按总专家数计算权重，激活/计算按 top-k 与 shared expert 估算。推理部署若专家跨节点，要结合节点内高带宽与跨节点 All-to-All 网络；热专家均衡与动态副本/路由策略比静态专家切分更复杂。",
            bullets: [
              "监控 expert token histogram、max/mean load、drop rate、All-to-All 时间、GPU 利用率方差。",
              "EP 组大小增大可容纳更多专家，但跨机通信与故障域也增大；不要把 EP 盲目开满全集群。",
              "MoE 模型的总参数 checkpoint 很大，权重加载、分片下载、缓存与冷启动都要计入服务设计。",
            ],
          },
        ],
        formula: {
          label: "显存与计算的两个口径",
          expression:
            "权重显存 ∝ 总专家参数　；　每 token FLOPs ∝ 激活专家数 × 每专家计算",
          note:
            "总参数不等于激活参数；但所有专家权重都必须能被集群显存装下。",
        },
        table: {
          title: "MoE 推理的三类瓶颈",
          headers: ["瓶颈", "症状", "缓解"],
          rows: [
            ["专家负载不均", "热门专家长尾、部分卡空闲", "均衡路由、容量因子、动态副本、token 重排"],
            ["All-to-All", "EP 跨机时通信占比高", "节点限制路由、分层 all-to-all、通信计算重叠"],
            ["小 GEMM", "低 batch、专家多导致矩阵碎片", "分组 GEMM、合并 token、批处理、共享专家"],
          ],
        },
        interview: {
          question: "MoE 推理一定比同激活参数量的 Dense 模型更快吗？",
          answer:
            "不一定。MoE 每 token FLOPs 可能接近同激活 Dense 模型，但存在 router、token 重排、分组 GEMM、All-to-All、专家负载不均和更大的权重加载。只有在 batch 足够填充专家、通信被隐藏、路由均衡且 kernel 高效时，稀疏激活的计算优势才能兑现。",
        },
        pitfall:
          "不要把“激活 37B”理解成“只需 37B 显存的权重”；部署仍需装下全部专家。",
        takeaway:
          "MoE 推理要同时算总权重显存、激活 FLOPs、专家路由分布与 All-to-All 时间。",
        sourceIds: ["deepseek-v3", "vllm-docs", "tensorrt-llm", "llm-notes"],
      },
      {
        id: "tiered-kv-cache",
        index: "3.8",
        title: "KV 分层缓存、传输与跨实例复用",
        minutes: 23,
        level: "进阶",
        summary:
          "当单卡 KV 容量成为瓶颈，系统开始把 KV 当成有层级的数据：GPU HBM → CPU 内存 → NVMe/远端存储，或者从 Prefill 实例传到 Decode 实例。核心是 block 粒度、布局、传输引擎、淘汰策略与一致性。",
        readings: [
          {
            heading: "KV Cache 的存储层次",
            body:
              "GPU 上的 Paged KV blocks 是热层，CPU DRAM 可作为容量层，NVMe/分布式存储可做冷层，跨实例则通过 NVLink、PCIe 或 RDMA 传输。LMCache/Mooncake 等系统探索 KV 复用与传输卸载；核心数据结构仍是 block 标识、token 范围、模型版本与布局。把冷 KV 换回 GPU 并非免费，必须比较重算 Prefill 与传输/加载的延迟。",
            bullets: [
              "前缀块命中时可直接复用；部分块或不同位置需要重算/补齐，不能按文件行随便拼接。",
              "跨实例传输要统一 dtype、head 排列、block size、量化 scale 与 TP layout；不同并行度通常不能直接使用同一份 KV 分片。",
              "引用计数、租约、版本与校验避免一个实例淘汰了另一个实例仍在读的 block。",
            ],
          },
          {
            heading: "什么场景值得做",
            body:
              "长 system prompt、多轮会话、文档问答、多副本共享前缀和 PD 分离最容易从 KV 复用中获益；一次性、完全不同的短 prompt 则可能只有管理开销。评估指标应包括命中率、命中节省的 Prefill FLOPs、传输时延、HBM/CPU 带宽、驱逐抖动与尾延迟，而不是只看“缓存了多少 GB”。",
            bullets: [
              "准入策略：按长度、复用概率与租期决定是否缓存；避免缓存少量一次性长文把热前缀挤掉。",
              "安全隔离：租户前缀、KV 哈希与加密/权限要隔离，防侧信道与数据泄漏。",
              "容量规划将缓存视为额外资源，不把所有 CPU/SSD 带宽假设为无限；优先保障在线 HBM 水位。",
            ],
          },
        ],
        table: {
          title: "KV 分层 vs 重算",
          headers: ["方案", "收益", "代价 / 何时不合适"],
          rows: [
            ["GPU 内 Prefix Cache", "TTFT 最低、路径最短", "HBM 容量有限、跨租户隔离复杂"],
            ["CPU DRAM 缓存", "容量大、PCIe 可搬运", "PCIe/内存带宽与拷贝延迟"],
            ["NVMe / 远端存储", "容量最便宜、可跨实例", "高延迟、元数据与序列化开销"],
            ["PD 跨池传输", "阶段解耦、独立扩容", "KV layout/并行度匹配、网络成本"],
          ],
        },
        interview: {
          question: "把一份 10GB 的 KV Cache 从 CPU 读回 GPU，真的比重新 Prefill 更快吗？",
          answer:
            "取决于 KV 大小、PCIe/内存带宽、Prefill FLOPs、GPU 算力与并发。若读回带宽只有 20GB/s，10GB 至少要 0.5s；而在强 GPU 上重算同样前缀可能只需几十毫秒。缓存不是天然更快，必须在真实长度、带宽与并发下比较传输时间和重算时间。",
        },
        pitfall:
          "不要忽略模型版本、tokenizer、位置与 TP layout；KV 不是可任意跨模型/跨并行度复用的普通二进制文件。",
        takeaway:
          "KV 分层题的核心是“命中—传输—重算”三者成本比较，加上布局一致性与租户隔离。",
        sourceIds: ["vllm-docs", "sglang", "paged-attention", "engineering-notes"],
      },
      {
        id: "inference-benchmark",
        index: "3.9",
        title: "推理压测与 Profiling：怎样测出可信的收益",
        minutes: 25,
        level: "高频",
        summary:
          "一个可信的推理 benchmark 必须同时定义 workload、硬件、并行度、精度、缓存状态与 SLO。只报“tokens/s 提升 2×”通常没有信息量，因为没有说明输入/输出长度、P99 与是否在相同质量约束下。",
        readings: [
          {
            heading: "压测矩阵：从单请求到在线到达",
            body:
              "先测单请求延迟曲线（batch=1/不同 prompt 长度），了解内存带宽与 kernel 上限；再测离线最大吞吐（固定输入/输出长度、不同并发）；最后做在线到达模型（Poisson/突发、真实长度分布、取消、多模型、缓存冷热）。记录吞吐、TTFT、TPOT/ITL、端到端 P50/P90/P99、错误率、GPU/显存/队列与 goodput。",
            bullets: [
              "冷启动与热缓存分开报告；Prefix 命中率、输入长度桶、并发和 batch 是必填上下文。",
              "压测工具（vLLM benchmark、TensorRT-LLM perf、GenAI-Perf、自定义负载器）必须用相同 tokenizer、采样参数与 stop 条件。",
              "质量约束不可省：量化/投机/裁剪如果改变输出分布或任务分数，需要同时给质量指标。",
            ],
          },
          {
            heading: "从现象回到瓶颈",
            body:
              "若 TTFT 高而 TPOT 正常，优先看排队、Prefill、KV 水位与长 prompt；若 TPOT 高，查 Decode batch、KV 读取、MoE All-to-All、CPU/Python 调度与网络；若吞吐高但 P99 差，查调度公平性、抢占重算、垃圾回收/日志与多租户干扰。Profiler 要关联到请求 ID、batch step 和 GPU timeline。",
            bullets: [
              "区分 GPU 利用率与 MFU：utilization 只表示 GPU 有多少时间忙，MFU 衡量有效 FLOPs 占理论上限多少；两者都不等于业务 goodput。",
              "报告实验时保存原始 CSV/JSON、脚本、版本与命令行，避免只贴一张柱状图。",
              "优化顺序：先修瓶颈与调度错误，再调 kernel/量化，再考虑投机/PD 等需要额外资源的技术。",
            ],
          },
        ],
        formula: {
          label: "Goodput 与分位数",
          expression:
            "Goodput = #requests_meeting_TTFT_TPOT_Error_SLO / duration",
          note:
            "吞吐、延迟与 SLO 是同一条曲线上的不同切面；只报最大吞吐容易掩盖交互式体验。",
        },
        table: {
          title: "压测结果最小报告模板",
          headers: ["维度", "必须记录", "避免的假象"],
          rows: [
            ["Workload", "输入/输出长度分布、到达过程、并发、取消", "固定 128/128 掩蓋长尾"],
            ["Model / Engine", "模型、精度、量化、引擎版本、TP/PP/EP", "不同版本/参数混比"],
            ["System", "GPU、显存、CPU、网络、缓存冷热", "看吞吐不看 KV 水位"],
            ["Outcome", "TTFT/TPOT/P99、错误率、goodput、质量", "只报平均 tokens/s"],
          ],
        },
        interview: {
          question: "两个方案压测都报 3000 tokens/s，你怎么判断哪个更好？",
          answer:
            "先对齐模型/硬件/长度分布/并发/精度与缓存状态，再看同 SLO 下的 goodput、TTFT/TPOT 分位数、显存并发、错误率与输出质量；若吞吐数字来自不同 batch 或不同长度，本身不可比。还要看运行成本、稳定性与运维复杂度。",
        },
        pitfall:
          "不要把离线最大吞吐当成在线服务能力；离线可以无限堆 batch，在线用户却会为排队和尾延迟付费。",
        takeaway:
          "一个合格的推理优化结果必须能回答：在什么负载下、用什么硬件、质量如何、SLO 多少、改了哪一项、复杂度是什么。",
        sourceIds: ["vllm-docs", "tensorrt-llm", "ai-system-design", "llm-system-design"],
      },
      {
        id: "edge-inference",
        index: "3.10",
        title: "端侧与边缘推理：GGUF、量化、异构后端与端云协同",
        minutes: 23,
        level: "核心",
        summary:
          "端侧推理的约束不是“GPU 不够大”这么简单，而是内存带宽、功耗、散热、模型冷启动、系统调度和碎片化芯片后端共同决定体验。端侧优化的第一原则是明确目标设备与可接受延迟/隐私边界。",
        readings: [
          {
            heading: "端侧瓶颈与量化格式",
            body:
              "手机/PC/车机通常没有数据中心级 HBM，模型权重必须从有限 DRAM/闪存加载，因此低比特 weight-only 量化、分块加载、mmap 与 KV Cache 压缩非常关键。llama.cpp 的 GGUF 提供 Q4/Q5/Q6_K 等格式与 CPU/GPU 混合执行；移动端引擎还会做算子融合、NEON/GPU/NPU delegate、权重打包与内存池复用。",
            bullets: [
              "INT4 权重量化能降低读取字节，但反量化、scale 元数据与 CPU/NPU 支持决定真实加速；不是所有设备都更快。",
              "端侧 7B 的主要约束往往是可用内存与功耗，而不是峰值算力；模型必须小于系统可用内存并留出 KV/系统余量。",
              "冷启动包括读取模型文件/解包/初始化 kernel；按模型驻留、分片加载、mmap 与缓存能显著影响首 token 体验。",
            ],
          },
          {
            heading: "端云协同与异构执行",
            body:
              "端云协同根据隐私、网络、电量、模型大小、任务复杂度与延迟预算路由：敏感/离线/低延迟任务本地，复杂推理或大模型上云；网络差时要支持本地降级与断网兜底。异构后端需要为 CPU/GPU/NPU 选择 kernel，做算子 fallback、数据 layout 转换与功耗/热节流控制。",
            bullets: [
              "评估指标：首次加载、首 token、token/s、内存峰值、功耗/温度、崩溃率、离线可用性与云端流量节省。",
              "设备碎片化要求 changelog、能力探测、fallback 与灰度；不能按一款旗舰机表现推断全量用户。",
              "隐私边界要明确：哪些输入/中间结果/缓存留在设备，哪些可上传，传输是否加密、是否可删除。",
            ],
          },
        ],
        table: {
          title: "端侧 vs 云端推理",
          headers: ["维度", "端侧", "云端"],
          rows: [
            ["资源", "内存/功耗/热受限，碎片化设备", "集中 GPU、可扩缩但成本高"],
            ["延迟", "无网络 RTT，冷启动/内存影响大", "网络 RTT、排队与跨地域延迟"],
            ["隐私", "数据可本地闭环，合规更友好", "需传输、租户隔离与审计"],
            ["模型", "小模型/量化/裁剪", "大模型、长上下文、多模态与复杂 Agent"],
          ],
        },
        interview: {
          question: "把 7B INT4 模型放到手机端，为什么仍可能 OOM 或卡顿？",
          answer:
            "INT4 权重约 3.5GB，但系统并不会把全部可用内存给应用；还要加 KV Cache、临时激活、反量化 buffer、tokenizer/运行时与 OS 其他进程。内存带宽和调度也会让 Decode 很慢，功耗/热节流进一步降频。因此必须测真实设备内存峰值与不同长度输入，而不是只看权重文件大小。",
        },
        pitfall:
          "不要用数据中心 GPU 吞吐推断手机/NPU；端侧的性能是内存、功耗、内核支持和系统调度的联合结果。",
        takeaway:
          "端侧题先问设备、内存、目标模型与隐私，再谈量化、mmap、异构 kernel、热节流和端云路由。",
        sourceIds: ["tensorrt-llm", "leetcuda", "llm-notes", "aigc-book"],
      },
    ],
  },
  {
    id: "week-4",
    week: "W04",
    title: "平台：把系统讲圆",
    subtitle: "K8s / 调度 → 网络存储 → 可观测性 → MLOps → RAG / Agent → 系统设计",
    theme: "平台与表达",
    outcome:
      "能从 GPU 调度、网络存储、可靠性与可观测性出发，完整回答千卡训练平台和在线推理平台设计，并用“假设—计算—架构—指标—故障—演进”组织 45 分钟面试。",
    chapters: [
      {
        id: "gpu-scheduling",
        index: "4.1",
        title: "Kubernetes GPU 调度、隔离与多租户",
        minutes: 22,
        level: "高频",
        summary:
          "平台不是在 YAML 里写 `nvidia.com/gpu: 1` 就结束了。真正的 GPU 调度要同时解决资源上报、成组启动、拓扑放置、隔离强度、优先级抢占、碎片与配额计费。",
        readings: [
          {
            heading: "Device Plugin 与原生的局限",
            body:
              "Kubernetes 通过 Device Plugin 上报 `nvidia.com/gpu` 这样的扩展资源，调度器按 Pod 申请的数量分配整卡。原生调度器对 GPU 拓扑、NVLink 域、NUMA、网络 rail 与跨节点 gang 约束理解有限，也不擅长处理多卡任务“要么一起启动，要么都不启动”的原子性；因此大规模训练通常叠加 Volcano、Kueue 或自研调度器。",
            bullets: [
              "Gang scheduling 保证一个分布式任务的 N 个 worker 同时拿齐资源，否则全部释放，避免占卡等待。",
              "拓扑感知要同时看节点内 NVLink/NUMA、节点间 IB/RoCE rail 与存储带宽；8 卡任务可能需要特定 8 卡机或交换机组。",
              "调度器不只最大化 GPU 数量利用，还要平衡碎片、等待时间、优先级、公平性与单位有效产出。",
            ],
          },
          {
            heading: "整卡、MIG、MPS 与 time-slicing",
            body:
              "整卡隔离最干净；MIG 把 GPU 切成带独立显存与 SM 的硬件实例，隔离最好但切分粒度受限且大任务碎片化；MPS 允许多进程共享 GPU，通过计算配额与有限显存隔离减少上下文切换，但故障与安全隔离弱于 MIG；time-slicing 按时间片暴露多个虚拟 GPU，适合开发/批处理，不具备强性能与故障隔离，不宜承载严格在线 SLO。",
            bullets: [
              "推理多租户还要隔离模型缓存、KV/Prefix Cache 命名空间、权重目录、网络、日志与凭证。",
              "配额要支持 tenant → project → queue 的层级，并考虑借用与抢占；低优先级任务应可 checkpoint 或被驱逐。",
              "计费口径最好包含 GPU-second、显存、存储与网络，而不是只看任务运行时间。",
            ],
          },
        ],
        table: {
          title: "GPU 共享方案怎么选",
          headers: ["方案", "隔离 / 调度特点", "适用与边界"],
          rows: [
            ["整卡", "硬件资源独占，隔离最好", "大训练、大推理、强 SLO；碎片可能高"],
            ["MIG", "硬件实例，独立显存与 SM", "稳定多租户推理；切分粒度受限"],
            ["MPS", "进程共享，计算配额", "同信任域、互补负载；故障隔离有限"],
            ["Time-slicing", "时间片轮流，多份虚拟 GPU", "开发测试、低利用率批处理；不适合强隔离"],
          ],
        },
        interview: {
          question: "一个 8 卡分布式任务提交后一直 pending，控制台显示集群总空闲卡数大于 8，为什么？",
          answer:
            "可能空闲卡分散在 3 个节点，不满足单机 8 卡或拓扑约束；也可能用了 gang scheduling，需要 8 个 worker 同时满足 CPU/内存/网络/存储；还可能是配额、污点、亲和性、镜像缓存或卷挂载不满足。先看调度器事件中的失败原因，再区分资源碎片、拓扑约束与控制面规则。",
        },
        pitfall:
          "不要把 time-slicing 当成强隔离的多租户方案；它只是让多个工作负载更容易分时看到 GPU。",
        takeaway:
          "平台回答的主线是“资源模型 → 调度约束 → 隔离方案 → 公平/抢占 → 计费与利用率”，每个结论都要落到任务形态。",
        sourceIds: ["k8s-gpu", "ray-docs", "infra-305"],
      },
      {
        id: "network-storage-data",
        index: "4.2",
        title: "网络、存储与数据管线",
        minutes: 24,
        level: "核心",
        summary:
          "训练集群的上限不仅由 GPU 决定：集合通信依赖低尾延迟网络，checkpoint 与数据加载依赖存储突发带宽，GPU 利用率经常被数据管线或慢节点拖低。",
        readings: [
          {
            heading: "RDMA、InfiniBand 与 RoCE",
            body:
              "RDMA 允许网卡直接读写已注册内存，绕过内核协议栈和多次拷贝，提供高带宽、低 CPU 开销与低尾延迟，适合 AllReduce、All-to-All 与 KV transfer。InfiniBand 是专用端到端网络，管理、拥塞与生态完整；RoCE 在以太网上实现 RDMA，成本与生态更友好，但需要无损网络、PFC/ECN、DCQCN 与严格运维。GPU Direct RDMA 还能减少主机内存绕行。",
            bullets: [
              "Fat-Tree 控制东西向流量的收敛比；Rail-Optimized 让同编号 GPU 走同一 rail，便于把 TP=8 留在机内并把跨机流量限制在对应 rail。",
              "拓扑感知调度要把通信最重的 rank 放在同 NVLink、同 leaf、同 rail；TCP/RDMA 的拓扑错配会让 scaling efficiency 骤降。",
              "平均带宽够不代表同步任务快，拥塞与 jitter 会让最快 rank 反复等最慢 rank。",
            ],
          },
          {
            heading: "数据加载与存储的三类负载",
            body:
              "数据集更看流式吞吐、随机读与元数据；checkpoint 看突发并发写、原子提交与恢复速度；模型产物看容量、版本分发与冷热分层。典型优化路径是并行文件系统/NVMe 缓存热数据、对象存储归档冷数据、大文件分片顺序读、预取双缓冲、固定内存异步 H2D；海量小文件会先打爆元数据服务。",
            bullets: [
              "GPU 规律性空洞：查 DataLoader worker、CPU、磁盘/对象存储、解码增强与 H2D，而不是只增加 worker。",
              "num_workers 受 CPU、内存、句柄和上下文切换限制；预取太深会放大延迟与内存占用。",
              "Checkpoint 需先写临时版本、分片/异步完成后提交 manifest，再允许其他 rank 引用；否则会恢复半份文件。",
            ],
          },
        ],
        table: {
          title: "训练链路的四层瓶颈",
          headers: ["层", "优先指标", "典型优化"],
          rows: [
            ["数据管线", "input wait、样本吞吐、CPU/IO", "预取、缓存、并行读取、GPU decode"],
            ["机内网络", "NVLink 利用率、PCIe/NUMA", "TP 放机内、NUMA/网卡亲和"],
            ["跨机网络", "IB/RoCE 吞吐、重传、jitter", "rail-aware、拓扑调度、拥塞控制"],
            ["存储", "突发带宽、IOPS、元数据延迟", "大文件、并行 FS、异步 checkpoint、分层缓存"],
          ],
        },
        interview: {
          question: "训练每隔几分钟 GPU 利用率就掉到 0，可能不是网络，如何排查数据管线？",
          answer:
            "用 timeline 对齐 GPU kernel、DataLoader wait 与存储 IO，看空洞是否周期性出现在每个 epoch、shuffle 或 checkpoint 时刻。再分别测样本解码 CPU、随机读 IOPS、顺序带宽、H2D 与小文件元数据，逐段缩小；用预取与缓存验证假设，而不是一次把所有 worker 拉满。",
        },
        pitfall:
          "不要把“网卡总带宽”当训练通信性能，也不要把存储容量单价当唯一选型指标；尾延迟和元数据吞吐更常决定体验。",
        takeaway:
          "把集群看成一台分布式计算机：网络是总线，存储是内存层次，数据管线是持续输入；三者都要用时间线而不是孤立平均值定位。",
        sourceIds: ["nccl-docs", "infra-305", "infra-why"],
      },
      {
        id: "reliability-observability",
        index: "4.3",
        title: "Checkpoint、容错与四层可观测性",
        minutes: 23,
        level: "高频",
        summary:
          "千卡任务里故障是常态。可靠的训练平台必须把“保存点、检测故障、重建通信组、恢复训练状态”做成协议；可观测性则要能从业务慢请求一路追到节点、GPU 与通信。",
        readings: [
          {
            heading: "从 Checkpoint 到可恢复训练",
            body:
              "完整训练状态不只有 model weight，还包括 optimizer states、LR scheduler、gradient scaler、RNG、数据采样位置、并行切分元数据与全局 step。同步保存会让所有 GPU 停下来等待共享存储；大规模常用分片并行写、后台拷贝、周期异步 checkpoint 与上一份已验证快照双缓冲。并行度变化后，还要通过重分片工具恢复。",
            bullets: [
              "有效训练时间占比 ≈ 无故障训练时间 /（训练时间 + 保存开销 + 故障恢复时间）；保存间隔要围绕 MTBF 与写入成本算。",
              "故障检测要覆盖进程退出、心跳失联、GPU Xid、ECC、网络链路与性能 straggler；rank monitor 是训练任务的一部分。",
              "恢复时重新 rendezvous、分配拓扑、加载分片并按原数据进度 seek；只恢复到“第 N 步权重”会造成样本重复或遗漏。",
            ],
          },
          {
            heading: "四层指标与一条 Request Trace",
            body:
              "硬件层看 GPU 利用率、显存、SM 时钟、温度、功耗、ECC/Xid、NVLink/IB；运行时看 batch/token budget、KV block、queue、Prefix 命中、NCCL 时间与算子占比；请求层看 TTFT、TPOT、tokens、取消、错误与路由；质量层看拒答、格式、任务评测与漂移。用 request_id 与 trace_id 把网关、调度、Prefill、KV transfer、Decode、流式响应串成一条时间线。",
            bullets: [
              "GPU 平均利用率低可能是数据等待、通信、同步、慢节点或伪空闲；必须分阶段看。",
              "告警绑定用户 SLO 与资源风险：最老排队时间、KV 水位、错误预算、checkpoint 成功率、待恢复时长。",
              "高基数标签（租户、模型、长度桶）要控制成本，重要维度可放日志/trace，指标做聚合。",
            ],
          },
        ],
        table: {
          title: "四层可观测性指标字典",
          headers: ["层", "代表指标", "能回答的问题"],
          rows: [
            ["硬件 / 集群", "GPU util、Xid、ECC、IB retrans、温度", "是不是某张卡或链路异常？"],
            ["运行时", "queue、batch、KV blocks、NCCL、operator time", "卡在调度、显存、通信还是算子？"],
            ["请求 / 质量", "TTFT、TPOT、P99、错误、tokens、评测", "用户为什么慢或结果变差？"],
            ["任务 / 成本", "有效训练占比、恢复时长、goodput、单位成本", "平台是否真的高效可靠？"],
          ],
        },
        interview: {
          question: "一个在线请求 TTFT 高，但 TPOT 正常，请给出从入口到 GPU 的排查顺序。",
          answer:
            "先用 trace 拆网关排队、Tokenize、路由、调度等待、Prefill 计算与流式首包。若集中在调度等待，查队列、admission、长 Prefill 抢占；若在 Prefill 计算，查输入长度、batching、KV 水位、MIG 争用与慢节点；若网关到首包之间有空档，查网络、序列化、流式 flush 与前端缓冲。TPOT 正常说明 Decode 阶段和权重读取基本健康。",
        },
        pitfall:
          "不要把监控等同于几张 GPU 利用率图；没有 request trace 和训练状态提交协议，无法做根因定位与可靠恢复。",
        takeaway:
          "可靠性的主线是“训练状态完整 + 提交原子 + 故障可检测 + 拓扑可重建”；可观测性的主线是“从症状关联到硬件与请求”。",
        sourceIds: ["vllm-docs", "infra-305", "ai-system-design"],
      },
      {
        id: "thousand-gpu-platform",
        index: "4.4",
        title: "系统设计：1000 卡训练平台",
        minutes: 28,
        level: "高频",
        summary:
          "1000 卡平台不是 Kubernetes 的放大版，而是一套把任务声明、拓扑调度、运行时、数据与 checkpoint、故障恢复、配额与成本组织起来的控制面与数据面系统。",
        readings: [
          {
            heading: "先定义需求、SLO 与非目标",
            body:
              "45 分钟设计题前 5 分钟先补齐：用户是谁（研究员、训练工程师、外部租户）、任务形态（单机开发、百卡预训练、长尾推理微调）、规模（1000 卡、目标利用率、排队目标）、可靠性（故障后多久恢复）、数据与模型规模、隔离和预算。把非目标也说出，例如首版不做跨地域、不做在线服务 SLA，让范围可控。",
            bullets: [
              "核心 SLO：排队时间、分配率、有效训练时间占比、GPU 利用率、checkpoint 成功率、恢复时长 MTTR、单位 GPU-hour 成本。",
              "容量估算先算控制面频率、调度 QPS、日志/trace 吞吐、checkpoint 突发带宽与元数据 ops，而不是只算 1000 张卡。",
              "把任务分为在线推理、训练、交互开发与批处理，资源模型不同；允许低优先级借用但必须可抢占与可恢复。",
            ],
          },
          {
            heading: "控制面、数据面与故障状态机",
            body:
              "控制面接收不可变任务声明（镜像、入口、资源形状、并行拓扑、数据与配额、优先级、最大时长），经校验、配额、队列进入调度器；调度器用 gang scheduling 原子分配，结合拓扑、亲和、抢占代价与 backfill。运行时负责 rendezvous、配置注入、镜像/数据缓存、指标日志与 checkpoint 服务。节点 monitor 检测故障后驱动状态机：Running → Suspect → Failed → Requeue → Recovering → Running。",
            bullets: [
              "数据面拆管理网络、存储网络与 GPU 计算网络；大任务做 rail-aware 放置和 NCCL 自检。",
              "Checkpoint 服务分片异步写到热存储，完成后提交 manifest；低优先级任务被抢占前也走同一提交路径。",
              "10× 演进：从单集群扩到多集群时，增加联邦调度、数据/镜像分发与跨集群身份，而不是把 etcd 无限放大。",
            ],
          },
        ],
        formula: {
          label: "平台容量与健康度",
          expression:
            "有效训练时间占比 = 有效计算时间 /（有效计算 + 故障 + 恢复 + 等待保存）",
          note:
            "1000 卡平台的优化目标不是“每张卡都显示忙”，而是高价值任务在约束下产生更多可复现的有效训练步。",
        },
        interview: {
          question: "为什么低优先级训练任务也必须支持 checkpoint，而不是直接 kill？",
          answer:
            "如果抢占总是从头开始，被抢占任务的浪费会累积，平台有效吞吐下降，用户也不敢提交长任务。可选方案是允许可恢复任务在抢占前保存或用最近提交点重排队，并在调度时把“已投入训练时间/恢复成本”计入抢占代价；不可恢复短任务则放独立队列。",
        },
        pitfall:
          "不要只列 Kubernetes、Prometheus、Redis。系统设计必须给出资源模型、调度决策、状态机、提交协议、数据流、指标与 10× 变化。",
        takeaway:
          "把平台讲成两个闭环：任务从提交到运行的控制闭环，以及 GPU、存储、网络和 checkpoint 产生的数据闭环。",
        sourceIds: ["k8s-gpu", "ray-docs", "infra-305", "ai-system-design"],
      },
      {
        id: "cluster-schedulers",
        index: "4.5",
        title: "Slurm、Volcano、Kueue 与 Ray：集群调度器怎么协作",
        minutes: 24,
        level: "核心",
        summary:
          "大集群通常不是“一个调度器管所有事”，而是多层调度：底层切分节点与 GPU，中间做队列/配额/抢占，上层做作业与服务编排。理解每层的状态与所有者，才能解释为什么队列积压、碎片与饥饿会同时出现。",
        readings: [
          {
            heading: "训练调度与在线编排的分工",
            body:
              "Slurm 在 HPC 训练中长期成熟，擅长分区、作业数组、优先级与拓扑约束；Kubernetes 擅长容器化服务、声明式 API 与生态；Volcano 为 K8s 补 batch/queue/gang/co-scheduling；Kueue 提供队列、配额借用与作业准入，把“能否排队”与“如何落地 Pod”解耦；Ray 提供分布式任务/Actor 编程模型和 Ray Train/Serve 运行时，可在 K8s 之上编排弹性 worker。",
            bullets: [
              "调度器的核心状态：Pending、Admitted、Scheduled、Running、Preempting、Succeeded/Failed；队列与配额是独立维度。",
              "Gang 任务需要同时满足所有 worker，尤其多机训练；只满足部分会占着卡等，造成死锁与浪费。",
              "拓扑约束（同机 8 卡、同交换机组、CPU/内存配比、NVMe、网络 rail）无法用普通 GPU 数量代替。",
            ],
          },
          {
            heading: "公平性、抢占与 backfill",
            body:
              "公平性可在租户、项目、用户与任务级别定义：DRF、dominant resource fairness、加权公平、优先级与配额借用各有偏向。抢占要估计被抢占任务的可恢复性、checkpoint 成本与已投入时间；低优先级任务更适合可抢占，交互式小任务可借助 backfill 填满大任务预留前的空洞，但不能破坏预留时间。",
            bullets: [
              "指标不能只报 GPU 分配率：还要看排队 P50/P95、碎片率、抢占损失、backfill 成功率、公平偏差与任务完成时间。",
              "多队列系统要防止“配额闲置时不能借、需要时又收不回”的死锁；定义借用/回收策略。",
              "调度器自身也要限流与高可用；大量小任务会让事件量、Pod 创建和状态同步成为瓶颈。",
            ],
          },
        ],
        table: {
          title: "调度组件职责对比",
          headers: ["组件", "主要职责", "典型边界"],
          rows: [
            ["Slurm", "HPC 作业队列、分区、优先级与拓扑", "容器/服务生态弱，需与 K8s 数据面整合"],
            ["Kubernetes", "Pod 调度、声明式控制与扩展资源", "原生 gang/队列/拓扑能力有限"],
            ["Volcano / Kueue", "Batch queue、gang、配额借用与准入", "需要与集群 Autoscaler、拓扑插件协同"],
            ["Ray", "任务/Actor 运行时与 Train/Serve", "资源来自底层集群；调度语义与 K8s 叠加"],
          ],
        },
        interview: {
          question: "Kubernetes 已经有 scheduler，为什么训练平台还要 Volcano/Kueue？",
          answer:
            "K8s 默认调度器是 Pod 级，不天然保证 64 个 worker 原子成组、不提供训练队列表与配额借用，也不理解复杂 GPU 拓扑与抢占成本。Volcano/Kueue 在其上补 batch/queue/admission/gang 和配额语义，再由底层调度器完成具体节点放置。",
        },
        pitfall:
          "不要把 Ray 当成底层资源提供者；它通常运行在 K8s/云节点上，仍需要配额、调度和故障恢复闭环。",
        takeaway:
          "调度题先画队列/配额、资源形状与拓扑约束，再讲 gang/抢占/backfill 与指标，而不是只报组件名。",
        sourceIds: ["k8s-gpu", "ray-docs", "infra-305", "career-roadmap"],
      },
      {
        id: "serving-autoscaling",
        index: "4.6",
        title: "推理网关、Auto Scaling 与过载保护",
        minutes: 24,
        level: "高频",
        summary:
          "LLM 在线服务的扩缩容不能照搬 Web 的 CPU HPA。请求的真实负载是输入/输出 token、KV 水位与排队，扩容单位是 TP 组或 PD 资源池，冷启动又与模型权重、编译和预热强相关。",
        readings: [
          {
            heading: "网关与路由层的职责",
            body:
              "API 网关负责鉴权、租户配额、限流、请求大小/上下文校验、流式连接、重试/取消、模型路由和审计。路由可按模型、版本、租户、长度、优先级、缓存命中与副本健康分流；对长 prompt 设置专用池或队列，避免一条大 Prefill 阻塞所有流式用户。重试要幂等并限制次数，避免故障时放大流量。",
            bullets: [
              "多模型路由分常驻、热池与冷启动：高频模型常驻，长尾模型按共享池加载；冷启动时把预计时间反馈给队列。",
              "流式服务要传播取消信号到推理引擎，及时释放 KV block 与 Decode 槽位；否则客户端断开后仍浪费 GPU。",
              "A/B、canary 与灰度在网关层按租户/比例/特征切流，并保留一键回滚与独立版本指标。",
            ],
          },
          {
            heading: "什么指标驱动扩缩容",
            body:
              "缩放信号综合：队列请求数、最老请求等待时间、Prefill token 到达率、活跃 Decode 序列、KV block 利用率、GPU 利用率、TTFT/TPOT 预测与业务流量预测。扩容按 TP/EP 组整体增加，缩容要等待在飞请求完成并防止抖动；保留 warm pool 或预热镜像/权重/编译缓存以缩短冷启动。",
            bullets: [
              "扩得快、缩得慢，给流式请求 drain 时间；Pod 的 readiness 必须等模型加载、warmup 与 KV pool 初始化完成。",
              "过载保护：队列上限、admission control、按优先级丢弃、限制上下文/输出长度、降级到小模型与非核心租户限流。",
              "不要只看 GPU 利用率：GPU 45% 也可能因 KV 饱和或最老排队超 SLO，而 GPU 85% 仍可满足当前负载。",
            ],
          },
        ],
        formula: {
          label: "扩缩容需求",
          expression:
            "Desired Replicas ≈ ceil(预测 Peak Concurrent Demand / 单副本安全容量) + warm_spare",
          note:
            "容量必须按同样长度分布与 SLO 压测得到；warm_spare 用于吸收冷启动和突发。",
        },
        table: {
          title: "LLM 服务的缩放信号",
          headers: ["信号", "代表什么", "误用风险"],
          rows: [
            ["Queue age / depth", "用户排队与即将超 SLO", "只按 QPS 会看不见长请求"],
            ["KV block waterline", "并发容量接近上限", "高水位还可能是缓存未命中/碎片"],
            ["Prefill/Decode tokens", "真实工作量与阶段压力", "请求数无法区分长短 prompt"],
            ["Goodput / SLO burn", "端到端健康", "只看平均吞吐会忽略 P99"],
          ],
        },
        interview: {
          question: "流量下降后 GPU 利用率从 80% 降到 20%，为什么自动缩容仍要很谨慎？",
          answer:
            "缩容会销毁模型副本与 KV 状态，正在生成的流需要 drain；缩得太快会让下一次突发遇到长冷启动和排队。同时缩容单位可能是 TP/EP 组或 PD 配对，不能随意拆半组。常见策略是扩容快、缩容慢，加稳定窗口、预测与 warm spare。",
        },
        pitfall:
          "不要把 HPA 的 CPU/QPS 模板直接复制到 LLM 服务；阶段、长度、缓存与冷启动都会使负载不可比。",
        takeaway:
          "在线推理平台的控制闭环：网关 → 路由/队列 → 引擎指标 → 扩缩容 → 预热/排空 → 过载降级 → SLO 反馈。",
        sourceIds: ["vllm-docs", "k8s-gpu", "llm-system-design", "ai-system-design"],
      },
      {
        id: "mlops-release",
        index: "4.7",
        title: "MLOps、模型注册、评测门禁与安全发布",
        minutes: 25,
        level: "核心",
        summary:
          "AI 平台的发布对象不只是代码，还包括模型权重、tokenizer、推理引擎、量化方案、Prompt/Agent 图、评测集与配置。版本不可变、评测可复现、发布可灰度可回滚，比堆一堆实验看板更重要。",
        readings: [
          {
            heading: "从实验到不可变 Release",
            body:
              "训练/微调流水线产出模型权重、config、tokenizer、数据/代码 commit、超参与环境 lock；模型注册中心为一次发布生成不可变 artifact digest，并关联元数据、来源、评测与审批。部署时服务编排不应直接拉“latest”，而应引用固定模型版本 + 引擎版本 + 量化版本 + 配置哈希，以便重现与回滚。",
            bullets: [
              "数据版本要能回答：训练用了哪些分片/去重版本/清洗版本；评测集是否泄漏、是否与线上分布匹配。",
              "模型、引擎与量化是一组组合 artifact；单独回滚模型而保留不兼容 KV layout/引擎会失败。",
              "凭证/密钥不进入 artifact；镜像与模型下载要校验签名/digest，防止供应链污染。",
            ],
          },
          {
            heading: "评测门禁与灰度",
            body:
              "离线门禁覆盖通用任务、安全/拒答、格式、长上下文、延迟/吞吐、资源水位与业务私有集；门禁阈值需预先注册，而不是上线前临时找有利数字。上线后先 shadow traffic 或小比例 canary，比较质量、错误、TTFT/TPOT、单位成本与租户影响；按租户/模型/特征分层，不只看全局平均。",
            bullets: [
              "发布状态机：Candidate → Offline Verified → Shadow → Canary → Stable/Rolled Back；每个门有 owner 与自动/人工阈值。",
              "回滚需要同时恢复路由权重、模型版本、缓存命名空间与 KV 兼容状态；新缓存不能污染旧版本。",
              "线上质量监控需要采样评测与用户反馈闭环；LLM judge 需做人工校准，防位置/长度/风格偏差。",
            ],
          },
        ],
        table: {
          title: "AI Release 的门禁层次",
          headers: ["层次", "验证什么", "失败动作"],
          rows: [
            ["Artifact", "权重、tokenizer、config、digest、许可", "拒绝注册/阻止部署"],
            ["Offline Eval", "任务质量、安全、长文、格式与回归", "阻止进入灰度"],
            ["Performance", "同 workload 的 TTFT/TPOT、goodput、显存", "缩容/回滚或降级配置"],
            ["Online", "业务指标、错误、租户影响、成本", "自动回滚/切流量/告警"],
          ],
        },
        interview: {
          question: "新模型离线平均分提升了 2%，但上线后长上下文请求错误率上升，发布流程应该在哪一步拦住它？",
          answer:
            "离线门禁应按长度分桶和长文任务单独设回归门，而不是只报平均；性能门也要覆盖长输入 KV/队列。Canary 应按输入长度分层监控并设自动熔断，保留旧模型与 KV 版本回滚；同时检查 tokenizer/位置编码/上下文上限与量化差异。",
        },
        pitfall:
          "不要把 MLOps 等同于实验跟踪或 CI；模型和推理引擎都是生产 artifact，需要不可变版本、分层评测和回滚。",
        takeaway:
          "MLOps 发布的闭环是：可复现 artifact → 资源/质量门禁 → 影子/灰度 → 分层监控 → 一键回滚 → 反馈再训练。",
        sourceIds: ["ray-docs", "ai-system-design", "engineering-notes", "llm-system-design"],
      },
      {
        id: "rag-agent-infra",
        index: "4.8",
        title: "RAG 与 Agent 运行时基础设施",
        minutes: 26,
        level: "核心",
        summary:
          "AI Infra 不只服务单次模型调用。RAG 要管理解析、索引、召回、重排与缓存；Agent 要管理工作流状态、工具调用、沙箱、上下文预算、持久化重试与评测。它们把 GPU 推理接到更长的数据与执行链路上。",
        readings: [
          {
            heading: "RAG 的系统数据流",
            body:
              "离线链路把文档解析、清洗、分块、Embedding、索引构建与版本化；在线链路做请求鉴权、query 改写、混合召回（稀疏 BM25 + 稠密向量）、rerank、上下文组装、LLM 生成、引用与流式返回。索引需要处理增量更新、删除、ACL 权限过滤与一致性；Embedding 模型和维度变化要重建索引版本，不能在线混用。",
            bullets: [
              "检索层指标：Recall@k、MRR、nDCG、索引新鲜度、权限过滤正确率；生成层看忠实度、答案相关性、引用覆盖率与无法回答兜底。",
              "缓存分为 query 结果、检索结果、embedding、KV Prefix 与最终回答；每层有不同失效与隐私边界。",
              "长上下文成本高，rerank/压缩/裁剪往往比把全部召回塞进 prompt 更便宜，也减少噪声。",
            ],
          },
          {
            heading: "Agent 运行时与沙箱",
            body:
              "Agent 把 LLM 当作决策器，但运行时需要管理上下文窗口、工具 schema、模型路由、并行子任务、状态机、持久化 step、超时/重试、幂等键与人工审批。工具执行应在隔离沙箱中完成，限制网络/文件系统/凭证权限，记录可审计 trace；长任务要用 checkpoint 与恢复，避免进程重启就丢失全部进度。",
            bullets: [
              "上下文工程：system prompt、记忆、工具结果、历史与 RAG 共享 token 预算；要主动压缩/摘要/丢弃并防止 prompt injection。",
              "工具调用要区分只读/写入/高权限；高风险动作需审批或二次确认，工具返回值视为不可信输入。",
              "评估 Agent 看任务成功率、步骤数、工具错误、延迟、成本、越权/注入率与恢复率，而不是只看单轮回答质量。",
            ],
          },
        ],
        table: {
          title: "RAG / Agent 的基础设施组件",
          headers: ["组件", "状态 / 责任", "主要故障"],
          rows: [
            ["索引服务", "文档版本、ACL、稀疏/稠密索引", "陈旧/删除不一致、权限泄漏、维度不匹配"],
            ["检索与重排", "召回、过滤、排序、上下文压缩", "召回低、延迟高、缓存污染"],
            ["工作流运行时", "图状态、step、重试、持久化", "重复执行、丢状态、上下文溢出"],
            ["工具沙箱", "隔离、凭证、配额、审计", "越权、注入、命令逃逸、外部依赖故障"],
          ],
        },
        interview: {
          question: "为什么 RAG 系统的瓶颈经常不在 LLM，而在检索或索引？",
          answer:
            "生成 token 只占链路一段；文档解析、Embedding、向量/关键词索引、过滤、rerank 和上下文拼装都可能成为高延迟或低质量来源。如果召回内容不对，模型再强也只能基于错误上下文作答；索引删除/权限不同步还会造成合规风险。因此要分别测检索 Recall/延迟与生成忠实度。",
        },
        pitfall:
          "不要把 Agent 当“多调几次模型”；状态、工具沙箱、权限、幂等、恢复与 trace 才是生产化的难点。",
        takeaway:
          "RAG/Agent Infra 的主线是把模型调用嵌入可版本化、可观测、可隔离、可恢复的数据与执行系统。",
        sourceIds: ["engineering-notes", "llm-notes", "ai-system-design", "llm-system-design"],
      },
      {
        id: "finops-cost",
        index: "4.9",
        title: "AI FinOps：GPU 利用率、单位经济与成本治理",
        minutes: 24,
        level: "高频",
        summary:
          "“降本”不是把实例规格调小，而是把 GPU-hours、显存、存储、网络、空闲与失败重跑统一换算成单位有效产出：每千 token、每次成功任务或每单位业务价值。",
        readings: [
          {
            heading: "成本账本怎么拆",
            body:
              "训练成本包括占用 GPU-hours、排队/失败/恢复浪费、checkpoint 存储、数据读取与工程人力；推理成本包括每副本 GPU-hours、KV 预留、冷启动、长尾模型、网络出口与缓存存储。把成本除到有效产出上：推理用“满足 SLO 的每千输出 token 成本”，训练用“每个有效 step/每份被接受的模型版本成本”。",
            bullets: [
              "GPU 利用率高不等于单位成本低：可能是在做大而无效的 batch、低质量路由、频繁抢占或重跑。",
              "闲置也分层：未分配卡、已分配但 GPU 低利用、KV 占着但低并发、长尾模型冷驻留，需要不同治理。",
              "计费/chargeback 粒度取决于组织，但至少要能按租户、项目、队列、任务与模型看用量和质量。",
            ],
          },
          {
            heading: "优化顺序与风险",
            body:
              "最快收益通常来自减少无效 token、Prefix 复用、队列与路由、提升有效利用率、修复失败重跑与碎片；其次才是量化、投机、PD 配比与换硬件。每项优化都同时记录质量、P95/P99 延迟、可靠性、复杂度与回滚风险，防止把成本转移到用户体验或工程债务。",
            bullets: [
              "训练侧：提高有效训练时间占比、减少 checkpoint/恢复开销、按任务优先级用可抢占资源、冷数据下沉与镜像缓存。",
              "推理侧：小模型路由、上下文/输出限制、缓存命中、动态副本、多模型混部与休眠；但要守住租户隔离与公平性。",
              "容量规划把 burst 与 reserve 分开，避免长期为极端峰值常驻大量卡；可用预留/竞价资源承载可恢复任务。",
            ],
          },
        ],
        formula: {
          label: "单位经济",
          expression:
            "推理 Unit Cost = 期间总资源成本 ÷ 满足质量与 SLO 的有效请求数（或输出 token 数）；训练 Unit Cost = 期间总资源成本 ÷ 有效训练步",
          note:
            "推理和训练是两套互斥口径，不要写成一个连除公式。分母必须包含质量与 SLO 约束；失败请求、超时请求、低质模型输出和无效重跑应剔除后再比较。",
        },
        table: {
          title: "降本手段的 ROI 顺序",
          headers: ["手段", "通常收益 / 成本", "风险"],
          rows: [
            ["减少无效 token / Prefix 缓存", "高，改动相对小", "缓存隔离、命中率与内容一致性"],
            ["路由与模型大小分层", "高，需质量评测", "误路由导致业务质量下降"],
            ["提高调度/利用率与故障恢复", "高，偏平台工程", "公平性、延迟抖动与实现复杂度"],
            ["量化 / 投机 / PD 分离", "中到高，依赖 workload", "质量回退、尾延迟、版本与运维成本"],
            ["直接换更便宜硬件", "不确定，周期长", "生态、迁移、供应链与性能不匹配"],
          ],
        },
        interview: {
          question: "老板要求推理成本降低 50%，你第一周会做什么？",
          answer:
            "先建立可观测的单位成本基线：按模型、租户、输入输出长度、goodput、GPU-hours、缓存和失败流量拆账；找最大的浪费项（空闲、长尾、重复 Prefill、过配、重跑）。优先做无质量风险的缓存/路由/容量修复，并把每项优化的 SLO、质量和复杂度一起做 A/B；硬件/量化作为需要评测的组合方案，不做单点承诺。",
        },
        pitfall:
          "不要只报“GPU 单价降了多少”；如果吞吐或质量下降，单位有效成本可能反而更高。",
        takeaway:
          "FinOps 的答案是“拆账 → 定义有效单位 → 找最大浪费 → 按 ROI 排序 → 带质量/SLO 做消融 → 持续治理”。",
        sourceIds: ["infra-305", "ai-system-design", "vllm-docs", "llm-system-design"],
      },
      {
        id: "interview-delivery",
        index: "4.10",
        title: "45 分钟系统设计表达与项目复盘",
        minutes: 25,
        level: "高频",
        summary:
          "最后一章不是知识清单，而是如何把前四周内容组织成面试官听得懂、追得下、记得住的答案。好答案总是先量化需求，再画数据流，再用故障与 10× 演进检验。",
        readings: [
          {
            heading: "系统设计五步骨架",
            body:
              "第一步圈定需求：把“设计一个 LLM 推理平台”改写成模型规模、长度分布、峰值 QPS、TTFT/TPOT、可用 GPU、容灾与预算。第二步算容量：算权重、KV、Prefill/Decode token 流量、单副本 goodput 与副本数。第三步画数据流：网关→鉴权/限流→路由→队列→调度→Prefill/Decode→缓存/降级→流式输出。第四步定指标：性能、利用率、质量、成本、可靠性各 1–2 个。第五步做取舍与演进：主方案、备选方案、触发切换的证据、10× 时先崩哪层。",
            bullets: [
              "每个组件都说“输入、状态、输出、失败模式”，避免把架构图画成没有数据流的 Logo 墙。",
              "主动给假设，并把估算写在白板上；不确定的数字用变量保留，面试官改条件时能继续推。",
              "先说主路径，再讲降级、灰度、回滚；不要一开始陷进细节。",
            ],
          },
          {
            heading: "项目复盘：用证据代替形容词",
            body:
              "项目介绍用四段：基线是什么、瓶颈如何被证明、方案为什么选它而不是备选、上线后收益与代价是什么。每个性能数字都要有口径：batch、输入输出长度、GPU 型号、精度、并发、分位数、是否含网络与前后处理。再准备一次失败或回归：你如何定位、如何回滚、如何避免再次发生。",
            bullets: [
              "弱表达：“我优化了 vLLM，吞吐提升了 2 倍。”强表达：“在 8×A100、输入 2K/输出 500、TP=2 下，goodput 从 X 到 Y，P99 TPOT 保持 <80ms；消融显示 continuous batching + Prefix Cache 贡献占大头。”",
              "备选方案至少讲一个：为什么没有直接上 PD 分离、为什么选 AWQ 而非 GPTQ、为什么用 FSDP 而非 ZeRO-3 外部实现。",
              "反问优先问团队真实约束：GPU 规模/拓扑、主要负载、当前 SLO、线上最痛故障、接下来 6 个月要扩哪一层。",
            ],
          },
        ],
        table: {
          title: "一个强答案与弱答案的差别",
          headers: ["环节", "弱答案", "强答案"],
          rows: [
            ["需求", "“高并发、低延迟”", "输入 2K/输出 500，峰值 100 QPS，TTFT<1s，TPOT P99<80ms"],
            ["容量", "“多部署几台 GPU”", "权重 14GB，算 KV 上限，压测单副本 goodput，再算副本与冗余"],
            ["取舍", "“用 vLLM 和 K8s”", "混部起步；压测证明阶段干扰后，再把 Prefill/Decode 分池"],
            ["项目", "“性能提升 2 倍”", "给基线、口径、消融、回归与代价，数字可复算"],
          ],
        },
        interview: {
          question: "面试官在你画完推理架构后问：“为什么要这么复杂？”你应该怎么回答？",
          answer:
            "回到约束与证据：哪一项 SLO 或资源限制迫使这个组件存在，去掉它会发生什么，是否有更简单备选，以及什么验证结果会让你改回简单方案。例如 PD 分离不是默认组件，只有当混部压测显示长 Prefill 显著伤害 TPOT，且收益高于 KV 传输与资源池碎片成本时才引入。",
        },
        pitfall:
          "不要在系统设计开头堆组件名，也不要在项目复盘中只讲成功结果。面试官真正判断的是：你能否定义问题、量化约束、解释取舍并验证结果。",
        takeaway:
          "四周知识最终收敛成一句话：先用数字定义约束，再用数据流和机制解释方案，最后用指标、故障和 10× 演进证明判断。",
        sourceIds: ["llm-system-design", "ai-system-design", "infra-305", "llm-notes"],
      },
    ],
  },
];
